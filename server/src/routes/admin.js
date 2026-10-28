import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  AuditEntry,
  Block,
  Category,
  Item,
  ROLES,
  SecurityOffice,
  User,
  getSettings,
} from '../models/index.js';
import { requireRole, revokeSessions } from '../middleware/auth.js';
import { AuditEntry as AuditModel, CustodyRecord as CustodyModel, DisposalRecord as DisposalModel, verifyChain } from '../models/index.js';
import { ah, HttpError } from '../utils/http.js';
import { audit } from '../services/audit.js';
import { env } from '../config/env.js';
import { mailConfigured, sendMail, verifyMail } from '../services/mail.js';
import { visionStatus } from '../services/vision.js';
import { enqueue, refreshAllMatches } from '../services/matching.js';

const router = Router();
router.use(requireRole('admin'));

router.get(
  '/overview',
  ah(async (_req, res) => {
    const [users, blocks, offices, categories, items, settings] = await Promise.all([
      User.countDocuments(),
      Block.countDocuments({ active: true }),
      SecurityOffice.countDocuments({ active: true }),
      Category.countDocuments({ active: true }),
      Item.countDocuments(),
      getSettings(),
    ]);
    const byRole = await User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]);
    res.json({
      counts: { users, blocks, offices, categories, items },
      usersByRole: Object.fromEntries(byRole.map((r) => [r._id, r.count])),
      settings,
    });
  })
);

router.get(
  '/users',
  ah(async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 80);
    const filter = q
      ? {
          $or: [
            { email: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
            { name: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } },
          ],
        }
      : {};
    const users = await User.find(filter).populate('office', 'name').sort({ createdAt: -1 }).limit(100);
    res.json({ users });
  })
);

const roleSchema = z.object({
  role: z.enum(ROLES),
  office: z.string().optional().nullable(),
});

router.patch(
  '/users/:id/role',
  ah(async (req, res) => {
    const { role, office } = roleSchema.parse(req.body);
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found.');
    const user = await User.findById(req.params.id);
    if (!user) throw new HttpError(404, 'User not found.');
    if (String(user._id) === String(req.user._id) && role !== 'admin') {
      throw new HttpError(400, 'You cannot remove your own admin access.');
    }
    if (role === 'security') {
      if (!office || !mongoose.isValidObjectId(office)) {
        throw new HttpError(400, 'Choose the security office this officer works at.');
      }
      if (!(await SecurityOffice.exists({ _id: office }))) throw new HttpError(400, 'Office not found.');
    }
    const before = user.role;
    user.role = role;
    user.office = role === 'security' ? office : null;
    await user.save();
    await audit(req, 'user.role_changed', 'User', user._id, { from: before, to: role, office });
    res.json({ user });
  })
);

const addSchema = z.object({
  email: z.string().trim().toLowerCase().max(200).email(),
  role: z.enum(ROLES),
  office: z.string().optional().nullable(),
});

/**
 * Adds a person by email before they first sign in, with their role. Security staff often have
 * no college email: anyone added here can sign in even when sign-in is limited to college domains.
 */
router.post(
  '/users',
  ah(async (req, res) => {
    const { email, role, office } = addSchema.parse(req.body);
    if (role === 'security') {
      if (!office || !mongoose.isValidObjectId(office) || !(await SecurityOffice.exists({ _id: office }))) {
        throw new HttpError(400, 'Choose the security office this officer works at.');
      }
    }
    const existing = await User.findOne({ email });
    if (existing && String(existing._id) === String(req.user._id)) throw new HttpError(400, 'That is your own account.');
    const user = await User.findOneAndUpdate(
      { email },
      { $set: { role, office: role === 'security' ? office : null, addedByAdmin: true, isActive: true }, $setOnInsert: { email } },
      { upsert: true, returnDocument: 'after' }
    ).populate('office', 'name');
    await audit(req, existing ? 'user.role_changed' : 'user.added', 'User', user._id, { role, office: office ?? null });
    res.status(existing ? 200 : 201).json({ user });
  })
);

/** Email status for the admin screen: is a real mail service set up, and who are codes sent from. */
router.get('/mail', (_req, res) => {
  res.json({
    configured: mailConfigured(),
    from: env.smtp.from,
    codesOnScreen: env.exposeDevOtp,
    allowedDomains: env.allowedEmailDomains,
  });
});

/** Sends a test email to the admin, to check the mail service settings. */
router.post(
  '/mail/test',
  ah(async (req, res) => {
    if (!mailConfigured()) throw new HttpError(400, 'Email is not set up yet. Add BREVO_API_KEY and MAIL_FROM on the server (see docs/LAUNCH.md).');
    const check = await verifyMail();
    if (!check.ok) throw new HttpError(502, `The mail service refused the settings: ${check.error}`);
    try {
      await sendMail({
        to: req.user.email,
        subject: 'Test email from Campus Lost & Found',
        text: 'Email is working. Sign-in codes and visit confirmations will arrive like this one.\nIf it landed in spam, mark it as not spam.',
      });
    } catch (err) {
      throw new HttpError(502, `The email could not be sent: ${err.message}`);
    }
    await audit(req, 'mail.tested', 'System', null);
    res.json({ message: `Test email sent to ${req.user.email}. Check the inbox and the spam folder.` });
  })
);

const activeSchema = z.object({ active: z.boolean() });

/** Disable an account (abuse, fake claims, someone who left) or turn it back on. */
router.patch(
  '/users/:id/active',
  ah(async (req, res) => {
    const { active } = activeSchema.parse(req.body);
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'User not found.');
    const user = await User.findById(req.params.id);
    if (!user) throw new HttpError(404, 'User not found.');
    if (String(user._id) === String(req.user._id)) throw new HttpError(400, 'You cannot disable your own account.');
    user.isActive = active;
    await user.save();
    // Signs them out on every device straight away.
    if (!active) await revokeSessions(user._id);
    await audit(req, active ? 'user.enabled' : 'user.disabled', 'User', user._id);
    res.json({ user: await User.findById(user._id).populate('office', 'name') });
  })
);

router.get('/vision', (_req, res) => res.json(visionStatus()));

router.post(
  '/matching/refresh',
  ah(async (req, res) => {
    const result = await enqueue(refreshAllMatches);
    await audit(req, 'matching.refreshed', 'System', null, result ?? {});
    res.json(result ?? {});
  })
);

router.get(
  '/audit',
  ah(async (_req, res) => {
    const entries = await AuditEntry.find()
      .populate('actor', 'name email role')
      .sort({ at: -1 })
      .limit(100);
    res.json({ entries });
  })
);

/**
 * Tamper check: recomputes the hash chain of custody, disposal and audit records.
 * Any record edited or deleted directly in the database shows up here.
 */
router.get(
  '/integrity',
  ah(async (_req, res) => {
    const [custody, disposal, auditLog] = await Promise.all([verifyChain(CustodyModel), verifyChain(DisposalModel), verifyChain(AuditModel)]);
    res.json({ checkedAt: new Date(), chains: { custody, disposal, audit: auditLog }, ok: custody.ok && disposal.ok && auditLog.ok });
  })
);

export default router;
