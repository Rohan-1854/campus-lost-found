import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  Belonging,
  Block,
  Category,
  CustodyRecord,
  Item,
  PrivateDetail,
  getSettings,
  nextRefCode,
} from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { ah, HttpError } from '../utils/http.js';
import { encryptJson } from '../utils/crypto.js';
import { audit } from '../services/audit.js';
import { notify, notifyOffice, publishChange } from '../services/live.js';
import { imageUpload, saveImage, deleteImage } from '../services/images.js';
import { reporterItemView } from '../serializers/item.js';
import { analyzeItem, enqueue } from '../services/matching.js';
import { requireRole } from '../middleware/auth.js';
import { reportLimiter } from '../middleware/limits.js';
import { lostMatchesForItem } from './lost.js';
import { assertOfficeAccess } from '../services/officeAccess.js';

const router = Router();

const POPULATE = [
  { path: 'category', select: 'name slug icon hidePhotos' },
  { path: 'foundBlock', select: 'name code type location' },
  { path: 'office', select: 'name landmark location opensAt closesAt phone' },
];

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');

const questionSchema = z.object({
  question: z.string().trim().min(3, 'Write the question').max(150),
  answer: z.string().trim().min(1, 'Write the answer').max(150),
});

const reportSchema = z.object({
  category: objectId,
  title: z.string().trim().min(3, 'Give the item a short name').max(80),
  description: z.string().trim().max(500).optional().default(''),
  color: z.string().trim().max(40).optional().default(''),
  brand: z.string().trim().max(40).optional().default(''),
  foundBlock: objectId,
  foundSpot: z.string().trim().max(120).optional().default(''),
  foundAt: z.coerce.date(),
  tagCode: z.string().trim().toUpperCase().regex(/^T[A-Z0-9]{7}$/).optional().or(z.literal('').transform(() => undefined)),
  hiddenDetails: z.string().trim().min(5, 'Describe at least one detail only the owner would know').max(800),
  questions: z.array(questionSchema).min(1, 'Add at least one verification question').max(5),
});

const uploads = imageUpload.fields([
  { name: 'photos', maxCount: 3 },
  { name: 'locationPhoto', maxCount: 1 },
]);

router.post(
  '/',
  requireAuth,
  reportLimiter,
  uploads,
  ah(async (req, res) => {
    if (!req.user.profileComplete) throw new HttpError(400, 'Complete your profile before reporting.');

    let questions;
    try {
      questions = JSON.parse(req.body.questions || '[]');
    } catch {
      throw new HttpError(400, 'questions: must be a list');
    }
    const data = reportSchema.parse({ ...req.body, questions });

    const now = Date.now();
    if (data.foundAt.getTime() > now + 5 * 60 * 1000) throw new HttpError(400, 'foundAt: cannot be in the future');
    if (data.foundAt.getTime() < now - 7 * 24 * 3600 * 1000) {
      throw new HttpError(400, 'foundAt: items found more than 7 days ago must be handed in at a security office directly');
    }

    const photos = req.files?.photos ?? [];
    const locationPhoto = req.files?.locationPhoto?.[0];
    if (photos.length === 0) throw new HttpError(400, 'photos: add at least one photo of the item');
    if (!locationPhoto) throw new HttpError(400, 'locationPhoto: add a photo of where you found it');

    const [category, block, settings] = await Promise.all([
      Category.findOne({ _id: data.category, active: true }),
      Block.findOne({ _id: data.foundBlock, active: true }),
      getSettings(),
    ]);
    if (!category) throw new HttpError(400, 'category: not found');
    if (!block) throw new HttpError(400, 'foundBlock: not found');
    if (!block.nearestOffice) throw new HttpError(400, 'No security office is set up for this place yet. Contact the admin office.');

    // A registered QR sticker on the item links it straight to its owner.
    const tagged = data.tagCode ? await Belonging.findOne({ tagCode: data.tagCode, status: { $ne: 'archived' } }) : null;

    // Strip metadata and store photos. Item photos may go public later; the location photo never does.
    const saved = [];
    try {
      for (const f of photos) saved.push({ ...(await saveImage(f.buffer, 'public', 'items')), takenBy: 'finder' });
      const loc = { ...(await saveImage(locationPhoto.buffer, 'private', 'locations')), takenBy: 'finder' };

      const item = await Item.create({
        refCode: await nextRefCode('LF'),
        category: category._id,
        title: data.title,
        description: data.description,
        color: data.color,
        brand: data.brand,
        foundBlock: block._id,
        foundSpot: data.foundSpot,
        foundAt: data.foundAt,
        finderPhotos: saved,
        locationPhoto: loc,
        reporter: req.user._id,
        office: block.nearestOffice,
        dropOffDeadline: new Date(now + settings.dropOffHours * 3600 * 1000),
        belonging: tagged?._id ?? null,
      });
      saved.push(loc);

      await PrivateDetail.create({
        item: item._id,
        sealed: encryptJson({ hiddenDetails: data.hiddenDetails, questions: data.questions }),
        updatedBy: req.user._id,
      });

      await CustodyRecord.create({
        item: item._id,
        action: 'reported',
        fromUser: req.user._id,
        office: block.nearestOffice,
        note: `Found at ${block.name}${data.foundSpot ? `, ${data.foundSpot}` : ''}`,
      });
      await audit(req, 'item.reported', 'Item', item._id, { refCode: item.refCode });

      // Analyse photos in the background so matching is instant once security receives it.
      enqueue(() => analyzeItem(item._id));

      await item.populate(POPULATE);
      if (tagged) {
        await Belonging.updateOne({ _id: tagged._id }, { $set: { lastFoundItem: item._id, lastFoundAt: new Date() } });
        notify(tagged.owner, {
          kind: 'tag',
          title: `Your ${tagged.title} was found`,
          body: `Someone scanned its sticker and is taking it to ${item.office?.name ?? 'security'}. Book a visit once it is logged in.`,
          link: '/belongings',
        });
      }
      notifyOffice(block.nearestOffice, {
        kind: 'incoming',
        title: `On its way to your desk: ${item.title}`,
        body: `${item.refCode}, found at ${block.name}. The finder has 24 hours to hand it in.`,
        link: `/desk/items/${item._id}`,
      });
      res.status(201).json({ item: reporterItemView(item) });
    } catch (err) {
      await Promise.all(saved.map((p) => deleteImage(p.path)));
      throw err;
    }
  })
);

router.get(
  '/mine',
  requireAuth,
  ah(async (req, res) => {
    const items = await Item.find({ reporter: req.user._id }).populate(POPULATE).sort({ createdAt: -1 }).limit(50);
    res.json({ items: items.map(reporterItemView) });
  })
);

router.get(
  '/:id',
  requireAuth,
  ah(async (req, res) => {
    const item = await Item.findById(req.params.id).populate(POPULATE);
    if (!item) throw new HttpError(404, 'Item not found.');
    const isReporter = String(item.reporter) === String(req.user._id);
    const isStaff = ['security', 'admin'].includes(req.user.role);
    if (!isReporter && !isStaff) throw new HttpError(404, 'Item not found.');

    const custody = await CustodyRecord.find({ item: item._id })
      .populate('officer', 'name')
      .populate('office', 'name')
      .sort({ at: 1 });

    res.json({
      item: reporterItemView(item),
      custody: custody.map((c) => ({
        action: c.action,
        at: c.at,
        office: c.office?.name ?? null,
        officer: c.officer?.name ?? null,
        storageSlot: isStaff ? c.storageSlot : undefined,
        note: c.note,
      })),
    });
  })
);

// Spec endpoint: match suggestions for a found item (security and admin only)
router.get(
  '/:id/matches',
  requireRole('security', 'admin'),
  ah(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found.');
    const item = await Item.findById(req.params.id).select('office status');
    if (!item) throw new HttpError(404, 'Item not found.');
    assertOfficeAccess(req, item);
    res.json({ matches: await lostMatchesForItem(req.params.id) });
  })
);

router.post(
  '/:id/cancel',
  requireAuth,
  ah(async (req, res) => {
    const item = await Item.findOne({ _id: req.params.id, reporter: req.user._id });
    if (!item) throw new HttpError(404, 'Item not found.');
    if (item.status !== 'awaiting_dropoff') {
      throw new HttpError(400, 'This item is already with security, so the report can no longer be withdrawn.');
    }
    item.status = 'cancelled';
    await item.save();
    await CustodyRecord.create({ item: item._id, action: 'cancelled', fromUser: req.user._id, note: 'Withdrawn by finder' });
    await audit(req, 'item.cancelled', 'Item', item._id);
    await item.populate(POPULATE);
    res.json({ item: reporterItemView(item) });
  })
);

export default router;
