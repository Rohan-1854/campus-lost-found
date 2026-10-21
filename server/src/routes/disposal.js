import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { CustodyRecord, DisposalRecord, Item, getSettings } from '../models/index.js';
import { requireRole } from '../middleware/auth.js';
import { ah, HttpError } from '../utils/http.js';
import { audit } from '../services/audit.js';

/** Disposal queue: unclaimed items, disposal with a permanent record, or a longer hold. */
const router = Router();
router.use(requireRole('security', 'admin'));

const DAY = 24 * 3600 * 1000;

function scope(req) {
  if (req.user.role === 'security') {
    if (!req.user.office) throw new HttpError(400, 'Your account is not linked to a security office yet. Ask an admin.');
    return { office: req.user.office };
  }
  return mongoose.isValidObjectId(req.query.office) ? { office: req.query.office } : {};
}

async function ownItem(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found.');
  const item = await Item.findOne({ _id: req.params.id, ...scope(req) });
  if (!item) throw new HttpError(404, 'Item not found at your office.');
  return item;
}

router.get(
  '/disposal',
  ah(async (req, res) => {
    const { unclaimedDays } = await getSettings();
    const where = scope(req);
    const [unclaimed, soon, disposed] = await Promise.all([
      Item.find({ ...where, status: 'unclaimed' }).populate('category', 'name').populate('office', 'name').sort({ unclaimedAt: 1 }).limit(200),
      Item.find({
        ...where,
        status: 'in_custody',
        'custody.receivedAt': { $lte: new Date(Date.now() - Math.max(unclaimedDays - 7, 0) * DAY) },
      })
        .populate('category', 'name')
        .sort({ 'custody.receivedAt': 1 })
        .limit(100),
      DisposalRecord.find().populate({ path: 'item', select: 'title refCode office', match: where }).populate('approvedBy', 'name').sort({ at: -1 }).limit(50),
    ]);
    const row = (i) => ({
      _id: String(i._id),
      refCode: i.refCode,
      title: i.title,
      category: i.category?.name ?? '',
      office: i.office?.name ?? '',
      storageSlot: i.custody?.storageSlot ?? '',
      receivedAt: i.custody?.receivedAt ?? null,
      unclaimedAt: i.unclaimedAt,
      holdUntil: i.holdUntil,
      photo: [...(i.officerPhotos || []), ...(i.finderPhotos || [])][0] ? `/media/${[...(i.officerPhotos || []), ...(i.finderPhotos || [])][0].path}` : null,
    });
    res.json({
      unclaimedDays,
      unclaimed: unclaimed.map(row),
      dueSoon: soon.map(row),
      disposed: disposed
        .filter((d) => d.item)
        .map((d) => ({ _id: String(d._id), item: { title: d.item.title, refCode: d.item.refCode }, method: d.method, recipient: d.recipient, note: d.note, approvedBy: d.approvedBy?.name, at: d.at })),
    });
  })
);

const disposeSchema = z.object({
  method: z.enum(['donated', 'recycled', 'destroyed', 'transferred']),
  recipient: z.string().trim().max(120).optional().default(''),
  note: z.string().trim().max(300).optional().default(''),
});

router.post(
  '/items/:id/dispose',
  ah(async (req, res) => {
    const data = disposeSchema.parse(req.body);
    if (['donated', 'transferred'].includes(data.method) && !data.recipient) {
      throw new HttpError(400, 'recipient: say who received it (NGO, department or office)');
    }
    const item = await ownItem(req);
    if (item.status !== 'unclaimed') throw new HttpError(409, 'Only items in the disposal queue can be disposed.');
    const r = await Item.updateOne({ _id: item._id, status: 'unclaimed' }, { $set: { status: 'disposed', disposedAt: new Date() } });
    if (r.modifiedCount !== 1) throw new HttpError(409, 'This item has already been disposed.');
    await DisposalRecord.create({ item: item._id, method: data.method, recipient: data.recipient, note: data.note, approvedBy: req.user._id });
    await CustodyRecord.create({
      item: item._id,
      action: 'disposed',
      officer: req.user._id,
      office: item.office,
      note: [data.method, data.recipient && `to ${data.recipient}`, data.note].filter(Boolean).join(', '),
    });
    await audit(req, 'item.disposed', 'Item', item._id, data);
    res.json({ ok: true });
  })
);

const holdSchema = z.object({ days: z.coerce.number().int().min(1).max(180) });

/** Keep an item (unclaimed or close to it) on the board for more days. */
router.post(
  '/items/:id/hold',
  ah(async (req, res) => {
    const { days } = holdSchema.parse(req.body);
    const item = await ownItem(req);
    if (!['unclaimed', 'in_custody'].includes(item.status)) throw new HttpError(409, 'Only stored items can be kept longer.');
    const holdUntil = new Date(Date.now() + days * DAY);
    await Item.updateOne({ _id: item._id }, { $set: { status: 'in_custody', holdUntil, unclaimedAt: null } });
    await CustodyRecord.create({ item: item._id, action: 'moved', officer: req.user._id, office: item.office, storageSlot: item.custody?.storageSlot ?? '', note: `Kept on the board for ${days} more days` });
    await audit(req, 'item.hold_extended', 'Item', item._id, { days });
    res.json({ ok: true, holdUntil });
  })
);

export default router;
