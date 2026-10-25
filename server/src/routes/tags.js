/**
 * Registered belongings with QR stickers.
 *
 * An owner registers a valuable (bag, laptop, ID card, bottle) and prints a QR sticker for it.
 * If it is lost, anyone who finds it scans the sticker: the "I found something" form opens
 * pre-filled, and the owner is notified the moment the report is filed. The public tag page
 * shows only the item type, never the owner's name or contact details.
 */
import crypto from 'node:crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Belonging, Category, LostReport } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { tagLookupLimiter } from '../middleware/limits.js';
import { ah, HttpError } from '../utils/http.js';
import { audit } from '../services/audit.js';
import { enqueue, matchLostReport } from '../services/matching.js';

const router = Router();

// No 0/O or 1/I so codes are easy to read aloud.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newTagCode() {
  const bytes = crypto.randomBytes(7);
  let s = 'T';
  for (const b of bytes) s += ALPHABET[b % ALPHABET.length];
  return s;
}

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');
const belongingSchema = z.object({
  category: objectId,
  title: z.string().trim().min(3, 'Give it a short name').max(80),
  color: z.string().trim().max(40).optional().default(''),
  brand: z.string().trim().max(40).optional().default(''),
  description: z.string().trim().max(300).optional().default(''),
});

function view(b) {
  return {
    _id: b._id,
    tagCode: b.tagCode,
    title: b.title,
    color: b.color,
    brand: b.brand,
    description: b.description,
    category: b.category?.name ? { _id: b.category._id, name: b.category.name } : b.category,
    status: b.status,
    lostReport: b.lostReport,
    lastFoundItem: b.lastFoundItem,
    lastFoundAt: b.lastFoundAt,
    createdAt: b.createdAt,
  };
}

router.get(
  '/mine',
  requireAuth,
  ah(async (req, res) => {
    const list = await Belonging.find({ owner: req.user._id, status: { $ne: 'archived' } })
      .populate('category', 'name')
      .sort({ createdAt: -1 });
    res.json({ belongings: list.map(view) });
  })
);

router.post(
  '/',
  requireAuth,
  ah(async (req, res) => {
    const data = belongingSchema.parse(req.body);
    const category = await Category.findOne({ _id: data.category, active: true });
    if (!category) throw new HttpError(400, 'category: not found');
    const count = await Belonging.countDocuments({ owner: req.user._id, status: { $ne: 'archived' } });
    if (count >= 20) throw new HttpError(400, 'You can register up to 20 belongings.');
    let b;
    for (let i = 0; i < 5 && !b; i += 1) {
      try {
        b = await Belonging.create({ ...data, owner: req.user._id, tagCode: newTagCode() });
      } catch (err) {
        if (err.code !== 11000) throw err;
      }
    }
    await audit(req, 'belonging.registered', 'Belonging', b._id);
    await b.populate('category', 'name');
    res.status(201).json({ belonging: view(b) });
  })
);

async function own(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Not found.');
  const b = await Belonging.findOne({ _id: req.params.id, owner: req.user._id }).populate('category', 'name');
  if (!b) throw new HttpError(404, 'Not found.');
  return b;
}

router.delete(
  '/:id',
  requireAuth,
  ah(async (req, res) => {
    const b = await own(req);
    b.status = 'archived';
    await b.save();
    res.json({ ok: true });
  })
);

/** One tap: "I lost this". Files a lost report from the registered details and starts matching. */
router.post(
  '/:id/lost',
  requireAuth,
  ah(async (req, res) => {
    const b = await own(req);
    if (b.lostReport) {
      const existing = await LostReport.findById(b.lostReport);
      if (existing && ['open', 'matched'].includes(existing.status)) return res.json({ lostReport: existing._id });
    }
    const now = Date.now();
    const report = await LostReport.create({
      owner: req.user._id,
      category: b.category._id,
      title: b.title,
      description: [b.description, `Registered tag ${b.tagCode}`].filter(Boolean).join('. '),
      color: b.color,
      brand: b.brand,
      lostBlock: null,
      lostSpot: '',
      lostFrom: new Date(now - 24 * 3600 * 1000),
      lostTo: new Date(now),
      photos: [],
    });
    b.status = 'lost';
    b.lostReport = report._id;
    await b.save();
    await audit(req, 'lost.reported', 'LostReport', report._id, { fromBelonging: String(b._id) });
    await enqueue(() => matchLostReport(report._id, { notify: false }));
    res.status(201).json({ lostReport: report._id });
  })
);

router.post(
  '/:id/found-again',
  requireAuth,
  ah(async (req, res) => {
    const b = await own(req);
    b.status = 'active';
    await b.save();
    res.json({ belonging: view(b) });
  })
);

/** Public: what a scanned sticker shows. Only the item type, nothing about the owner. */
router.get(
  '/code/:code',
  tagLookupLimiter,
  ah(async (req, res) => {
    const code = String(req.params.code || '').toUpperCase();
    if (!/^T[A-Z0-9]{7}$/.test(code)) throw new HttpError(404, 'This tag is not registered.');
    const b = await Belonging.findOne({ tagCode: code, status: { $ne: 'archived' } }).populate('category', 'name');
    if (!b) throw new HttpError(404, 'This tag is not registered.');
    res.json({
      tag: {
        tagCode: b.tagCode,
        title: b.title,
        color: b.color,
        brand: b.brand,
        category: { _id: b.category._id, name: b.category.name },
      },
    });
  })
);

export default router;
