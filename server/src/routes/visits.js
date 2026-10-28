import { Router } from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { handoverCodeLimiter } from '../middleware/limits.js';
import { assertOfficeAccess } from '../services/officeAccess.js';
import { withLock } from '../utils/lock.js';
import { z } from 'zod';
import {
  Appointment,
  Claim,
  CustodyRecord,
  Handover,
  Item,
  LostReport,
  MatchSuggestion,
  Otp,
  PrivateDetail,
  getSettings,
} from '../models/index.js';
import { requireRole } from '../middleware/auth.js';
import { ah, HttpError } from '../utils/http.js';
import { decryptJson, encryptJson, randomOtp } from '../utils/crypto.js';
import { env } from '../config/env.js';
import { audit } from '../services/audit.js';
import { notify, notifyOffice, publishChange } from '../services/live.js';
import { sendMail } from '../services/mail.js';
import { imageUpload, saveImage, deleteImage } from '../services/images.js';
import { campusDay, campusTime, addDays } from '../services/slots.js';
import { ACTIVE_CLAIM, endAppointment, releaseItemIfFree, verificationOutcome } from '../services/claims.js';

/**
 * Security desk side of a claim: today's visits, the verification challenge and the
 * supervised handover. Admins can look; only security officers can verify or hand over.
 */
const router = Router();
router.use(requireRole('security', 'admin'));
const officerOnly = requireRole('security');

const shortCode = (claim) => String(claim._id).slice(-6).toUpperCase();

function scopeOffice(req) {
  if (req.user.role === 'security') {
    if (!req.user.office) throw new HttpError(400, 'Your account is not linked to a security office yet. Ask an admin.');
    return req.user.office;
  }
  return mongoose.isValidObjectId(req.query.office) ? req.query.office : null;
}

function person(u) {
  return u
    ? { _id: String(u._id), name: u.name, email: u.email, registrationId: u.registrationId, phone: u.phone, department: u.department, hostel: u.hostel, room: u.room }
    : null;
}

router.get(
  '/appointments',
  ah(async (req, res) => {
    const office = scopeOffice(req);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.day)) ? String(req.query.day) : campusDay(new Date());
    const where = { slotStart: { $gte: campusTime(day, '00:00'), $lt: campusTime(addDays(day, 1), '00:00') } };
    if (office) where.office = office;
    const appts = await Appointment.find(where)
      .populate({ path: 'claim', populate: [{ path: 'claimant', select: 'name registrationId department' }, { path: 'item', select: 'title refCode finderPhotos officerPhotos' }] })
      .sort({ slotStart: 1 });
    res.json({
      day,
      appointments: appts
        .filter((a) => a.claim)
        .map((a) => ({
          _id: String(a._id),
          claimId: String(a.claim._id),
          code: shortCode(a.claim),
          slotStart: a.slotStart,
          slotEnd: a.slotEnd,
          status: a.status,
          claimStatus: a.claim.status,
          claimant: a.claim.claimant ? { name: a.claim.claimant.name, registrationId: a.claim.claimant.registrationId, department: a.claim.claimant.department } : null,
          item: a.claim.item
            ? {
                _id: String(a.claim.item._id),
                title: a.claim.item.title,
                refCode: a.claim.item.refCode,
                photo: [...(a.claim.item.officerPhotos || []), ...(a.claim.item.finderPhotos || [])][0]?.path
                  ? `/media/${[...(a.claim.item.officerPhotos || []), ...(a.claim.item.finderPhotos || [])][0].path}`
                  : null,
              }
            : null,
        })),
    });
  })
);

/** Find a visit by the 6-character booking code the owner shows. */
router.get(
  '/claims/lookup',
  ah(async (req, res) => {
    const code = String(req.query.code || '').trim().toLowerCase();
    if (!/^[0-9a-f]{6}$/.test(code)) throw new HttpError(400, 'Enter the 6-character booking code.');
    const office = scopeOffice(req);
    const appts = await Appointment.find(office ? { office } : {}).select('claim').sort({ slotStart: -1 }).limit(2000);
    const hit = appts.find((a) => String(a.claim).endsWith(code));
    if (!hit) throw new HttpError(404, 'No visit with that booking code at this desk.');
    res.json({ id: String(hit.claim) });
  })
);

async function loadClaim(id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Visit not found.');
  const claim = await Claim.findById(id)
    .populate('claimant', 'name email registrationId phone department hostel room')
    .populate({ path: 'item', populate: [{ path: 'category', select: 'name' }, { path: 'foundBlock', select: 'name' }, { path: 'office', select: 'name' }] })
    .populate('verification.officer', 'name');
  if (!claim || !claim.item) throw new HttpError(404, 'Visit not found.');
  return claim;
}

function assertDesk(req, claim) {
  if (req.user.role === 'security' && String(claim.item.office?._id ?? claim.item.office) !== String(req.user.office)) {
    throw new HttpError(403, 'This item is kept at a different security office.');
  }
}

/** Nobody decides their own claim: an officer who is also the claimant must hand it to a colleague. */
function assertNotOwnClaim(req, claim) {
  if (String(claim.claimant?._id ?? claim.claimant) === String(req.user._id)) {
    throw new HttpError(403, 'This is your own claim. Another officer must verify and hand it over.');
  }
}

async function claimDetail(claim) {
  const item = claim.item;
  const [appt, pd, competing, history, handover] = await Promise.all([
    Appointment.findOne({ claim: claim._id }),
    PrivateDetail.findOne({ item: item._id }).select('+sealed'),
    Claim.find({ item: item._id, _id: { $ne: claim._id }, status: { $in: [...ACTIVE_CLAIM, 'completed'] } }).populate('claimant', 'name registrationId'),
    Claim.aggregate([{ $match: { claimant: claim.claimant._id } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Handover.findOne({ claim: claim._id }),
  ]);
  const counts = Object.fromEntries(history.map((h) => [h._id, h.n]));
  const priv = pd ? decryptJson(pd.sealed) : null;
  return {
    _id: String(claim._id),
    code: shortCode(claim),
    status: claim.status,
    statement: claim.statement,
    claimant: person(claim.claimant),
    // Fraud signal: earlier claims by this person that failed verification
    claimantHistory: { rejected: counts.rejected ?? 0, completed: counts.completed ?? 0, noShow: counts.no_show ?? 0 },
    item: {
      _id: String(item._id),
      refCode: item.refCode,
      title: item.title,
      category: item.category?.name,
      color: item.color,
      brand: item.brand,
      foundBlock: item.foundBlock?.name,
      foundAt: item.foundAt,
      status: item.status,
      storageSlot: item.custody?.storageSlot ?? '',
      photos: [...(item.officerPhotos || []), ...(item.finderPhotos || [])].map((p) => `/media/${p.path}`),
    },
    privateDetails: priv,
    appointment: appt ? { slotStart: appt.slotStart, slotEnd: appt.slotEnd, status: appt.status } : null,
    competing: competing.map((c) => ({ _id: String(c._id), status: c.status, name: c.claimant?.name, registrationId: c.claimant?.registrationId })),
    verification: {
      officer: claim.verification?.officer?.name ?? null,
      at: claim.verification?.at ?? null,
      results: claim.verification?.results ?? [],
      passed: claim.verification?.passed ?? null,
      note: claim.verification?.note ?? '',
    },
    handover: handover ? { _id: String(handover._id), visitAt: handover.visitAt, otpConfirmed: handover.otpConfirmed } : null,
  };
}

router.get(
  '/claims/:id',
  ah(async (req, res) => {
    const claim = await loadClaim(req.params.id);
    assertDesk(req, claim);
    await audit(req, 'claim.viewed', 'Claim', claim._id);
    res.json({ claim: await claimDetail(claim) });
  })
);

const verifySchema = z.object({
  results: z.array(z.object({ question: z.string().min(1).max(200), passed: z.boolean() })).min(1).max(5),
  idChecked: z.literal(true, { message: 'Check the college ID card before verifying' }),
  note: z.string().trim().max(300).optional().default(''),
});

router.post(
  '/claims/:id/verify',
  officerOnly,
  ah(async (req, res) => {
    const data = verifySchema.parse(req.body);
    const claim = await loadClaim(req.params.id);
    assertDesk(req, claim);
    assertNotOwnClaim(req, claim);
    if (claim.status !== 'scheduled') throw new HttpError(409, 'This visit has already been decided.');

    const pd = await PrivateDetail.findOne({ item: claim.item._id }).select('+sealed');
    const expected = (pd ? decryptJson(pd.sealed)?.questions ?? [] : []).map((q) => q.question);
    if (expected.length === 0) throw new HttpError(400, 'This item has no verification questions. Add hidden details on the item page first.');
    const asked = new Set(data.results.map((r) => r.question));
    if (!expected.every((q) => asked.has(q))) throw new HttpError(400, 'Mark an answer for every question.');

    // Another owner already verified or collected it: this one can't proceed.
    const winner = await Claim.findOne({ item: claim.item._id, _id: { $ne: claim._id }, status: { $in: ['verified', 'completed'] } });
    if (winner) throw new HttpError(409, 'Another person has already been verified for this item. Speak to your supervisor.');

    const outcome = verificationOutcome(data.results.filter((r) => expected.includes(r.question)));
    claim.verification = {
      officer: req.user._id,
      at: new Date(),
      results: data.results,
      passed: outcome.passed,
      note: data.note,
    };
    claim.status = outcome.passed ? 'verified' : 'rejected';
    if (!outcome.passed) claim.decidedAt = new Date();
    await claim.save();
    await endAppointment(claim._id, 'attended');
    if (!outcome.passed) await releaseItemIfFree(claim.item._id);
    await audit(req, outcome.passed ? 'claim.verified' : 'claim.verification_failed', 'Claim', claim._id, { score: outcome.score });
    notify(claim.claimant._id, outcome.passed
      ? { kind: 'verified', title: `Verified: ${claim.item.title}`, body: 'The officer will now send your handover code.', link: `/claims/${claim._id}` }
      : { kind: 'cancelled', title: `Not verified: ${claim.item.title}`, body: 'Your answers did not match the hidden details, so the item was not handed over.', link: `/claims/${claim._id}` });

    res.json({ outcome, claim: await claimDetail(await loadClaim(claim._id)) });
  })
);

router.post(
  '/claims/:id/no-show',
  officerOnly,
  ah(async (req, res) => {
    const claim = await loadClaim(req.params.id);
    assertDesk(req, claim);
    if (claim.status !== 'scheduled') throw new HttpError(409, 'This visit has already been decided.');
    claim.status = 'no_show';
    claim.decidedAt = new Date();
    await claim.save();
    await endAppointment(claim._id, 'no_show');
    await releaseItemIfFree(claim.item._id);
    await audit(req, 'claim.no_show', 'Claim', claim._id);
    notify(claim.claimant._id, { kind: 'cancelled', title: `Missed visit: ${claim.item.title}`, body: 'You can book a new visit from the item page.', link: `/board/${claim.item._id}` });
    res.json({ claim: await claimDetail(await loadClaim(claim._id)) });
  })
);

/** Sends the owner a one-time code that proves they are the account holder at the desk. */
router.post(
  '/claims/:id/handover-code',
  officerOnly,
  handoverCodeLimiter,
  ah(async (req, res) => {
    const claim = await loadClaim(req.params.id);
    assertDesk(req, claim);
    assertNotOwnClaim(req, claim);
    if (claim.status !== 'verified') throw new HttpError(409, 'Verify the owner before sending a handover code.');
    const code = randomOtp(6);
    await Otp.deleteMany({ ref: claim._id, purpose: 'handover' });
    await Otp.create({
      email: claim.claimant.email,
      purpose: 'handover',
      ref: claim._id,
      codeHash: await bcrypt.hash(code, 10),
      sealedCode: encryptJson(code),
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });
    let emailed = true;
    try {
      await sendMail({
        to: claim.claimant.email,
        code,
        subject: `Handover code for ${claim.item.title}: ${code}`,
        text: `Read this code to the security officer to collect ${claim.item.title} (${claim.item.refCode}): ${code}\nIt expires in 10 minutes. It also appears on your visit page in the app.`,
      });
    } catch (err) {
      // The code also shows on the owner's visit page, so the handover can go ahead.
      emailed = false;
      console.error('[mail] handover code not emailed:', err.message);
    }
    await audit(req, 'handover.code_sent', 'Claim', claim._id);
    notify(claim.claimant._id, { kind: 'code', title: 'Your handover code is ready', body: `Open your visit page and read the code to the officer to collect ${claim.item.title}.`, link: `/claims/${claim._id}` });
    res.json({ message: emailed ? `Code sent to ${claim.claimant.email}. It also shows on their visit page.` : 'The email could not be sent, but the code shows on the owner\'s visit page in the app.', ...(env.exposeDevOtp ? { devOtp: code } : {}) });
  })
);

const handoverSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code from the owner'),
  name: z.string().trim().min(2).max(80),
  registrationId: z.string().trim().min(3).max(30),
  phone: z.string().trim().min(10).max(15),
  department: z.string().trim().min(2).max(80),
  hostel: z.string().trim().max(60).optional().default(''),
  room: z.string().trim().max(20).optional().default(''),
});

router.post(
  '/claims/:id/handover',
  officerOnly,
  imageUpload.single('livePhoto'),
  ah(async (req, res) => {
    const data = handoverSchema.parse(req.body);
    if (!req.file) throw new HttpError(400, 'livePhoto: take a photo of the person collecting the item');
    const claim = await loadClaim(req.params.id);
    assertDesk(req, claim);
    assertNotOwnClaim(req, claim);
    if (claim.status !== 'verified') throw new HttpError(409, 'The owner must pass verification before handover.');

    const otp = await withLock(`handover:${claim._id}`, async () => {
      const current = await Otp.findOne({ ref: claim._id, purpose: 'handover', usedAt: null }).select('_id expiresAt');
      if (!current || current.expiresAt < new Date()) throw new HttpError(400, 'The handover code has expired. Send a new one.');
      // Count the attempt first, atomically, so parallel guesses can't skip the 5-try limit.
      const counted = await Otp.updateOne({ _id: current._id, usedAt: null, attempts: { $lt: 5 } }, { $inc: { attempts: 1 } });
      if (counted.modifiedCount !== 1) throw new HttpError(429, 'Too many wrong codes. Send a new one.');
      const otp = await Otp.findById(current._id);
      if (!(await bcrypt.compare(data.code, otp.codeHash))) {
        throw new HttpError(400, 'That code does not match. Ask the owner to read it again.');
      }
      return otp;
    });

    // Lock the item: only one handover can ever succeed.
    const locked = await Item.updateOne(
      { _id: claim.item._id, status: { $in: ['claim_in_progress', 'in_custody'] } },
      { $set: { status: 'returned', returnedAt: new Date() } }
    );
    if (locked.modifiedCount !== 1) throw new HttpError(409, 'This item has already been handed over.');

    const photo = await saveImage(req.file.buffer, 'private', 'handovers').catch(async (err) => {
      await Item.updateOne({ _id: claim.item._id }, { $set: { status: 'claim_in_progress', returnedAt: null } });
      throw err;
    });
    try {
      const { handoverDataRetentionDays } = await getSettings();
      const { code: _code, ...snapshot } = data;
      const handover = await Handover.create({
        item: claim.item._id,
        claim: claim._id,
        owner: claim.claimant._id,
        officer: req.user._id,
        office: claim.item.office._id ?? claim.item.office,
        visitAt: new Date(),
        ownerSnapshot: encryptJson(snapshot),
        livePhotoPath: photo.path,
        otpConfirmed: true,
        purgeAfter: new Date(Date.now() + handoverDataRetentionDays * 24 * 3600 * 1000),
      });
      otp.usedAt = new Date();
      await otp.save();

      claim.status = 'completed';
      claim.decidedAt = new Date();
      await claim.save();

      // Everyone else waiting for this item is told it has gone to its verified owner.
      const others = await Claim.find({ item: claim.item._id, _id: { $ne: claim._id }, status: { $in: ACTIVE_CLAIM } }).populate('claimant', 'email');
      for (const o of others) {
        o.status = 'rejected';
        o.decidedAt = new Date();
        o.verification = { ...o.verification, note: 'Item handed over to another verified owner' };
        await o.save();
        await endAppointment(o._id, 'cancelled');
        notify(o.claimant?._id, { kind: 'cancelled', title: `Visit cancelled: ${claim.item.title}`, body: 'It was collected by its verified owner.', link: `/claims/${o._id}` });
        if (o.claimant?.email) {
          sendMail({ to: o.claimant.email, subject: `Visit cancelled: ${claim.item.title}`, text: `${claim.item.title} (${claim.item.refCode}) has been collected by its verified owner, so your visit is cancelled.` }).catch(() => {});
        }
      }

      await CustodyRecord.create({
        item: claim.item._id,
        action: 'handed_over',
        officer: req.user._id,
        toUser: claim.claimant._id,
        office: claim.item.office._id ?? claim.item.office,
        note: `Verified owner, OTP confirmed, booking ${shortCode(claim)}`,
      });
      const lostIds = await LostReport.find({ owner: claim.claimant._id }).distinct('_id');
      await MatchSuggestion.updateMany({ item: claim.item._id, lostReport: { $in: lostIds } }, { $set: { status: 'claimed' } });
      const matchedReports = await MatchSuggestion.find({ item: claim.item._id, lostReport: { $in: lostIds } }).distinct('lostReport');
      await LostReport.updateMany({ _id: { $in: matchedReports } }, { $set: { status: 'recovered' } });
      await MatchSuggestion.updateMany({ item: claim.item._id, status: 'suggested' }, { $set: { status: 'dismissed' } });
      await audit(req, 'item.handed_over', 'Item', claim.item._id, { claim: String(claim._id), handover: String(handover._id) });

      notify(claim.claimant._id, { kind: 'returned', title: `You collected ${claim.item.title}`, body: 'The handover is recorded. Glad it found its way back.', link: `/claims/${claim._id}` });
      notify(claim.item.reporter?._id ?? claim.item.reporter, { kind: 'returned', title: `${claim.item.title} is back with its owner`, body: 'The item you handed in has been returned. Thank you for helping.', link: `/items/${claim.item._id}` });
      sendMail({
        to: claim.claimant.email,
        subject: `You collected ${claim.item.title}`,
        text: `This confirms ${claim.item.title} (${claim.item.refCode}) was handed to you at ${claim.item.office.name ?? 'the security office'}.`,
      }).catch(() => {});

      res.json({ claim: await claimDetail(await loadClaim(claim._id)) });
    } catch (err) {
      await deleteImage(photo.path);
      await Item.updateOne({ _id: claim.item._id, status: 'returned' }, { $set: { status: 'claim_in_progress', returnedAt: null } });
      throw err;
    }
  })
);

/** The handover entry log, decrypted. Security and admin only; every view is audited. */
router.get(
  '/handovers/by-item/:itemId',
  ah(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.itemId)) throw new HttpError(404, 'Not found.');
    const item = await Item.findById(req.params.itemId).select('office status');
    if (!item) throw new HttpError(404, 'Not found.');
    assertOfficeAccess(req, item);
    const h = await Handover.findOne({ item: req.params.itemId })
      .select('+ownerSnapshot +livePhotoPath')
      .populate('officer', 'name')
      .populate('office', 'name');
    if (!h) return res.json({ handover: null });
    await audit(req, 'handover.viewed', 'Handover', h._id);
    res.json({
      handover: {
        _id: String(h._id),
        visitAt: h.visitAt,
        officer: h.officer?.name,
        office: h.office?.name,
        otpConfirmed: h.otpConfirmed,
        purged: h.purged,
        purgeAfter: h.purgeAfter,
        owner: h.purged ? null : decryptJson(h.ownerSnapshot),
        livePhoto: h.purged || !h.livePhotoPath ? null : `/media/${h.livePhotoPath}`,
      },
    });
  })
);

export default router;
