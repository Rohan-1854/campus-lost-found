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
import { requireRole } from '../middleware/auth.js';
import { AuditEntry as AuditModel, CustodyRecord as CustodyModel, DisposalRecord as DisposalModel, verifyChain } from '../models/index.js';
import { ah, HttpError } from '../utils/http.js';
import { audit } from '../services/audit.js';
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
    const q = String(req.query.q || '').trim();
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
