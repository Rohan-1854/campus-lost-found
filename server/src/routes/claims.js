import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Appointment, Claim, Item, MatchSuggestion, LostReport, Otp, SecurityOffice, User } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { claimLimiter } from '../middleware/limits.js';
import { ah, HttpError } from '../utils/http.js';
import { decryptJson } from '../utils/crypto.js';
import { audit } from '../services/audit.js';
import { notify, notifyOffice, publishChange } from '../services/live.js';
import { sendMail } from '../services/mail.js';
import { availableSlots, checkSlot } from '../services/slots.js';
import { ACTIVE_CLAIM, endAppointment, releaseItemIfFree } from '../services/claims.js';
import { publicItemView } from '../serializers/item.js';
import { BOARD_STATUSES } from './board.js';

/** Owner side: claim an item from the board and book a visit to the security office. */
const router = Router();
router.use(requireAuth);

const ITEM_POP = [
  { path: 'category', select: 'name slug icon hidePhotos' },
  { path: 'foundBlock', select: 'name code type' },
  { path: 'office', select: 'name landmark opensAt closesAt' },
];

const fmt = (d) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: process.env.CAMPUS_TZ || 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(d);

const shortCode = (claim) => String(claim._id).slice(-6).toUpperCase();

async function claimView(claim) {
  const [appt, otp] = await Promise.all([
    Appointment.findOne({ claim: claim._id }).populate('office', 'name landmark phone opensAt closesAt'),
    claim.status === 'verified'
      ? Otp.findOne({ ref: claim._id, purpose: 'handover', usedAt: null, expiresAt: { $gt: new Date() } }).select('+sealedCode')
      : null,
  ]);
  return {
    _id: String(claim._id),
    code: shortCode(claim),
    status: claim.status,
    statement: claim.statement,
    item: claim.item && typeof claim.item === 'object' && 'refCode' in claim.item ? publicItemView(claim.item) : null,
    appointment: appt
      ? {
          slotStart: appt.slotStart,
          slotEnd: appt.slotEnd,
          status: appt.status,
          office: appt.office ? { name: appt.office.name, landmark: appt.office.landmark, phone: appt.office.phone } : null,
        }
      : null,
    // Only the claimant ever receives this, and only while it is valid.
    handoverCode: otp?.sealedCode ? decryptJson(otp.sealedCode) : null,
    createdAt: claim.createdAt,
  };
}

router.get(
  '/slots',
  ah(async (req, res) => {
    if (!mongoose.isValidObjectId(req.query.item)) throw new HttpError(400, 'item: missing');
    const item = await Item.findOne({ _id: req.query.item, status: { $in: BOARD_STATUSES } }).select('office');
    if (!item) throw new HttpError(404, 'This item is no longer on the board.');
    const office = await SecurityOffice.findById(item.office);
    res.json({
      office: { name: office.name, landmark: office.landmark, opensAt: office.opensAt, closesAt: office.closesAt, slotMinutes: office.slotMinutes },
      days: await availableSlots(office),
    });
  })
);

const claimSchema = z.object({
  item: z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id'),
  slotStart: z.coerce.date(),
  statement: z.string().trim().max(600).optional().default(''),
});

router.post(
  '/',
  claimLimiter,
  ah(async (req, res) => {
    if (!req.user.profileComplete) throw new HttpError(400, 'Complete your profile first. Security needs it to identify you.');
    const data = claimSchema.parse(req.body);

    const item = await Item.findOne({ _id: data.item, status: { $in: BOARD_STATUSES } });
    if (!item) throw new HttpError(404, 'This item is no longer on the board.');
    if (String(item.reporter) === String(req.user._id)) {
      throw new HttpError(400, 'You reported finding this item, so you cannot claim it.');
    }
    const mine = await Claim.findOne({ item: item._id, claimant: req.user._id, status: { $in: ACTIVE_CLAIM } });
    if (mine) throw new HttpError(409, 'You already have a visit booked for this item.');
    const active = await Claim.countDocuments({ claimant: req.user._id, status: { $in: ACTIVE_CLAIM } });
    if (active >= 3) throw new HttpError(400, 'You can have up to 3 visits booked at a time. Finish or cancel one first.');

    const office = await SecurityOffice.findById(item.office);
    const problem = await checkSlot(office, data.slotStart);
    if (problem) throw new HttpError(409, problem);

    const claim = await Claim.create({ item: item._id, claimant: req.user._id, statement: data.statement });
    try {
      await Appointment.create({
        claim: claim._id,
        office: office._id,
        slotStart: data.slotStart,
        slotEnd: new Date(data.slotStart.getTime() + office.slotMinutes * 60 * 1000),
      });
    } catch (err) {
      await Claim.deleteOne({ _id: claim._id });
      throw err;
    }
    // Re-check capacity after writing, in case two people booked the last place at once.
    const taken = await Appointment.countDocuments({ office: office._id, slotStart: data.slotStart, status: 'booked' });
    if (taken > office.visitorsPerSlot) {
      await Appointment.deleteOne({ claim: claim._id });
      await Claim.deleteOne({ _id: claim._id });
      throw new HttpError(409, 'That slot just filled up. Pick another time.');
    }

    await Item.updateOne({ _id: item._id, status: 'in_custody' }, { $set: { status: 'claim_in_progress' } });
    const lostIds = await LostReport.find({ owner: req.user._id }).distinct('_id');
    await MatchSuggestion.updateMany({ item: item._id, lostReport: { $in: lostIds } }, { $set: { status: 'claimed' } });
    await audit(req, 'claim.created', 'Claim', claim._id, { item: String(item._id), slotStart: data.slotStart });

    sendMail({
      to: req.user.email,
      subject: `Visit booked: ${item.title} (${item.refCode})`,
      text: `Your visit to ${office.name} is booked for ${fmt(data.slotStart)}.\n${office.landmark}\nBring your college ID card. The officer will ask you questions about the item before handing it over.\nBooking code: ${shortCode(claim)}`,
    }).catch((e) => console.error('[mail]', e.message));

    notifyOffice(office._id, {
      kind: 'visit',
      title: `Visit booked for ${item.title}`,
      body: `${fmt(data.slotStart)}, booking ${shortCode(claim)}`,
      link: `/desk/claims/${claim._id}`,
    });
    notify(req.user._id, {
      kind: 'visit',
      title: `Visit booked: ${item.title}`,
      body: `${fmt(data.slotStart)} at ${office.name}. Bring your college ID.`,
      link: `/claims/${claim._id}`,
    });
    // Let the finder know (no details about who claimed it).
    notify(item.reporter, {
      kind: 'visit',
      title: `A possible owner is coming for ${item.title}`,
      body: 'Security will check their answers before handing it over.',
      link: `/items/${item._id}`,
    });
    const finder = await User.findById(item.reporter).select('email');
    if (finder?.email) {
      sendMail({
        to: finder.email,
        subject: `Someone has booked a visit to collect ${item.title}`,
        text: `A possible owner has booked a visit at ${office.name} to collect the ${item.title} (${item.refCode}) you handed in. Security will check their answers before handing it over. Thank you for helping.`,
      }).catch(() => {});
    }

    await claim.populate({ path: 'item', populate: ITEM_POP });
    res.status(201).json({ claim: await claimView(claim) });
  })
);

router.get(
  '/mine',
  ah(async (req, res) => {
    const claims = await Claim.find({ claimant: req.user._id }).populate({ path: 'item', populate: ITEM_POP }).sort({ createdAt: -1 }).limit(30);
    res.json({ claims: await Promise.all(claims.map(claimView)) });
  })
);

async function ownClaim(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Visit not found.');
  const claim = await Claim.findOne({ _id: req.params.id, claimant: req.user._id }).populate({ path: 'item', populate: ITEM_POP });
  if (!claim) throw new HttpError(404, 'Visit not found.');
  return claim;
}

router.get(
  '/:id',
  ah(async (req, res) => {
    res.json({ claim: await claimView(await ownClaim(req)) });
  })
);

router.post(
  '/:id/cancel',
  ah(async (req, res) => {
    const claim = await ownClaim(req);
    if (claim.status !== 'scheduled') throw new HttpError(400, 'This visit can no longer be cancelled.');
    claim.status = 'cancelled';
    claim.decidedAt = new Date();
    await claim.save();
    await endAppointment(claim._id, 'cancelled');
    await releaseItemIfFree(claim.item._id);
    await audit(req, 'claim.cancelled', 'Claim', claim._id);
    res.json({ claim: await claimView(claim) });
  })
);

export default router;

