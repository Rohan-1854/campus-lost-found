import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { CustodyRecord, Item, PrivateDetail, SecurityOffice, getSettings } from '../models/index.js';
import { requireRole } from '../middleware/auth.js';
import { ah, HttpError } from '../utils/http.js';
import { decryptJson, encryptJson } from '../utils/crypto.js';
import { audit } from '../services/audit.js';
import { notify, notifyOffice, publishChange } from '../services/live.js';
import { sendMail } from '../services/mail.js';
import { imageUpload, saveImage, deleteImage } from '../services/images.js';
import { reporterItemView, staffItemView } from '../serializers/item.js';
import { enqueue, matchItem } from '../services/matching.js';
import { lostMatchesForItem } from './lost.js';
import { assertOfficeAccess } from '../services/officeAccess.js';

/** Security desk: receiving items from finders, storage, and the staff view of each item. */
const router = Router();
router.use(requireRole('security', 'admin'));

const POPULATE = [
  { path: 'category', select: 'name slug icon hidePhotos' },
  { path: 'foundBlock', select: 'name code type location' },
  { path: 'office', select: 'name landmark location opensAt closesAt phone' },
  { path: 'reporter', select: 'name email registrationId phone department' },
  { path: 'custody.receivedBy', select: 'name' },
];

/** Officers work at one office; admins may pick any office (or all, with no filter). */
function officeScope(req) {
  if (req.user.role === 'security') {
    if (!req.user.office) throw new HttpError(400, 'Your account is not linked to a security office yet. Ask an admin.');
    return req.user.office;
  }
  const q = req.query.office;
  if (q && mongoose.isValidObjectId(q)) return q;
  return null;
}

function summaryRow(item) {
  return {
    ...reporterItemView(item),
    reporterName: item.reporter?.name ?? '',
    storageSlot: item.custody?.storageSlot ?? '',
    receivedAt: item.custody?.receivedAt ?? null,
  };
}

router.get(
  '/summary',
  ah(async (req, res) => {
    const office = officeScope(req);
    const where = office ? { office } : {};
    const settings = await getSettings();
    const ageingCutoff = new Date(Date.now() - Math.max(settings.unclaimedDays - 7, 1) * 24 * 3600 * 1000);

    const [incoming, inCustody, ageing, officeDoc] = await Promise.all([
      Item.find({ ...where, status: 'awaiting_dropoff' }).populate(POPULATE).sort({ dropOffDeadline: 1 }).limit(50),
      Item.find({ ...where, status: { $in: ['in_custody', 'claim_in_progress'] } })
        .populate(POPULATE)
        .sort({ 'custody.receivedAt': -1 })
        .limit(100),
      Item.find({ ...where, status: 'in_custody', 'custody.receivedAt': { $lte: ageingCutoff } })
        .populate(POPULATE)
        .sort({ 'custody.receivedAt': 1 })
        .limit(50),
      office ? SecurityOffice.findById(office).select('name landmark opensAt closesAt') : null,
    ]);

    res.json({
      office: officeDoc,
      unclaimedDays: settings.unclaimedDays,
      incoming: incoming.map(summaryRow),
      inCustody: inCustody.map(summaryRow),
      ageing: ageing.map(summaryRow),
    });
  })
);

/** Find an item by the reference code the finder shows at the desk. */
router.get(
  '/lookup',
  ah(async (req, res) => {
    const ref = String(req.query.ref || '').trim().toUpperCase();
    if (!/^LF-\d{4}-\d{4}$/.test(ref)) throw new HttpError(400, 'Enter a reference code like LF-2610-0042.');
    const item = await Item.findOne({ refCode: ref }).select('_id');
    if (!item) throw new HttpError(404, `No item with reference ${ref}.`);
    res.json({ id: String(item._id) });
  })
);

async function loadStaffItem(id, req = null) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Item not found.');
  const item = await Item.findById(id)
    .populate(POPULATE)
    .populate({ path: 'belonging', select: 'tagCode title owner', populate: { path: 'owner', select: 'name registrationId' } });
  if (!item) throw new HttpError(404, 'Item not found.');
  if (req) assertOfficeAccess(req, item);
  const pd = await PrivateDetail.findOne({ item: item._id }).select('+sealed');
  return { item, privateDetails: pd ? decryptJson(pd.sealed) : null };
}

async function custodyFor(itemId) {
  const records = await CustodyRecord.find({ item: itemId })
    .populate('officer', 'name')
    .populate('fromUser', 'name')
    .populate('office', 'name')
    .sort({ at: 1 });
  return records.map((c) => ({
    action: c.action,
    at: c.at,
    office: c.office?.name ?? null,
    officer: c.officer?.name ?? null,
    fromUser: c.fromUser?.name ?? null,
    storageSlot: c.storageSlot,
    note: c.note,
  }));
}

router.get(
  '/items/:id',
  ah(async (req, res) => {
    const { item, privateDetails } = await loadStaffItem(req.params.id, req);
    await audit(req, 'item.private_viewed', 'Item', item._id);
    res.json({ item: staffItemView(item, { privateDetails }), custody: await custodyFor(item._id) });
  })
);

router.get(
  '/items/:id/matches',
  ah(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found.');
    const item = await Item.findById(req.params.id).select('office status');
    if (!item) throw new HttpError(404, 'Item not found.');
    assertOfficeAccess(req, item);
    res.json({ matches: await lostMatchesForItem(req.params.id) });
  })
);

const receiveSchema = z.object({
  storageSlot: z.string().trim().min(1, 'Enter where you stored it, e.g. Shelf B / Bin 12').max(60),
  conditionNote: z.string().trim().max(300).optional().default(''),
});

router.post(
  '/items/:id/receive',
  imageUpload.fields([{ name: 'officerPhotos', maxCount: 3 }]),
  ah(async (req, res) => {
    const data = receiveSchema.parse(req.body);
    const photos = req.files?.officerPhotos ?? [];
    if (photos.length === 0) throw new HttpError(400, 'officerPhotos: take at least one photo of the item at the desk');

    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found.');
    const item = await Item.findById(req.params.id);
    if (!item) throw new HttpError(404, 'Item not found.');
    if (String(item.reporter) === String(req.user._id)) {
      throw new HttpError(403, 'You reported finding this item. Another officer must log it in.');
    }
    if (item.status !== 'awaiting_dropoff') {
      throw new HttpError(409, 'This item has already been received or closed.');
    }

    // The finder may walk to a different desk than suggested; the item then belongs to this desk.
    const deskOffice = req.user.role === 'security' ? req.user.office : item.office;
    const saved = [];
    try {
      for (const f of photos) saved.push({ ...(await saveImage(f.buffer, 'public', 'items')), takenBy: 'officer' });

      const prevOffice = String(item.office);
      // Atomic: only succeeds if the item is still waiting, so two desks can't both receive it.
      const result = await Item.updateOne(
        { _id: item._id, status: 'awaiting_dropoff' },
        {
          $set: {
            officerPhotos: saved,
            office: deskOffice,
            status: 'in_custody',
            custody: {
              receivedBy: req.user._id,
              receivedAt: new Date(),
              storageSlot: data.storageSlot,
              conditionNote: data.conditionNote,
            },
          },
        }
      );
      if (result.modifiedCount !== 1) throw new HttpError(409, 'This item has already been received or closed.');

      await CustodyRecord.create({
        item: item._id,
        action: 'received',
        fromUser: item.reporter,
        officer: req.user._id,
        office: deskOffice,
        storageSlot: data.storageSlot,
        note: [
          data.conditionNote && `Condition: ${data.conditionNote}`,
          prevOffice !== String(deskOffice) && 'Handed in at a different desk than suggested',
        ]
          .filter(Boolean)
          .join('. '),
      });
      await audit(req, 'item.received', 'Item', item._id, { storageSlot: data.storageSlot });
    } catch (err) {
      await Promise.all(saved.map((p) => deleteImage(p.path)));
      throw err;
    }

    // Item is now on the board: analyse its photos and alert owners with matching lost reports.
    enqueue(() => matchItem(item._id));

    const { item: fresh, privateDetails } = await loadStaffItem(item._id);
    notify(fresh.reporter?._id ?? fresh.reporter, {
      kind: 'received',
      title: `${fresh.title} is now with security`,
      body: `${fresh.office?.name ?? 'The security office'} logged it in and it is on the board for its owner. Thank you.`,
      link: `/items/${fresh._id}`,
    });
    if (fresh.reporter?.email) {
      sendMail({
        to: fresh.reporter.email,
        subject: `Thanks for handing in ${fresh.title} (${fresh.refCode})`,
        text: `${fresh.office?.name} has logged in the ${fresh.title} you found. It is now on the found-items board for its owner. Thank you for helping.`,
      }).catch((e) => console.error('[mail]', e.message));
    }
    res.json({ item: staffItemView(fresh, { privateDetails }), custody: await custodyFor(item._id) });
  })
);

const moveSchema = z.object({
  storageSlot: z.string().trim().min(1, 'Enter the new storage place').max(60),
  note: z.string().trim().max(200).optional().default(''),
});

router.post(
  '/items/:id/move',
  ah(async (req, res) => {
    const data = moveSchema.parse(req.body);
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found.');
    const item = await Item.findById(req.params.id);
    if (!item) throw new HttpError(404, 'Item not found.');
    assertOfficeAccess(req, item);
    if (!['in_custody', 'claim_in_progress', 'unclaimed'].includes(item.status)) {
      throw new HttpError(409, 'Only items in storage can be moved.');
    }
    const from = item.custody.storageSlot;
    item.custody.storageSlot = data.storageSlot;
    await item.save();
    await CustodyRecord.create({
      item: item._id,
      action: 'moved',
      officer: req.user._id,
      office: item.office,
      storageSlot: data.storageSlot,
      note: [`From ${from || 'unknown'} to ${data.storageSlot}`, data.note].filter(Boolean).join('. '),
    });
    await audit(req, 'item.moved', 'Item', item._id, { from, to: data.storageSlot });
    const { item: fresh, privateDetails } = await loadStaffItem(item._id);
    res.json({ item: staffItemView(fresh, { privateDetails }), custody: await custodyFor(item._id) });
  })
);

const privateSchema = z.object({
  hiddenDetails: z.string().trim().min(5).max(800),
  questions: z
    .array(z.object({ question: z.string().trim().min(3).max(150), answer: z.string().trim().min(1).max(150) }))
    .min(1)
    .max(5),
});

/** Officers can add details they notice at the desk (e.g. a phone wallpaper). */
router.put(
  '/items/:id/private',
  ah(async (req, res) => {
    const data = privateSchema.parse(req.body);
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found.');
    const item = await Item.findById(req.params.id).select('_id status office');
    if (!item) throw new HttpError(404, 'Item not found.');
    assertOfficeAccess(req, item);
    if (['returned', 'disposed', 'cancelled'].includes(item.status)) throw new HttpError(409, 'This item is closed.');
    await PrivateDetail.findOneAndUpdate(
      { item: item._id },
      { $set: { sealed: encryptJson(data), updatedBy: req.user._id } },
      { upsert: true }
    );
    await audit(req, 'item.private_updated', 'Item', item._id);
    const { item: fresh, privateDetails } = await loadStaffItem(item._id);
    res.json({ item: staffItemView(fresh, { privateDetails }) });
  })
);

export default router;
