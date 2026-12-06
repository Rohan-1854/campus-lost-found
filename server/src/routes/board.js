import { Router } from 'express';
import mongoose from 'mongoose';
import { photoSearchLimiter } from '../middleware/limits.js';
import { Item, VisionFeature } from '../models/index.js';
import { ah, HttpError } from '../utils/http.js';
import { imageUpload } from '../services/images.js';
import { analyzePhoto, photoSimilarity } from '../services/vision.js';
import { publicItemView } from '../serializers/item.js';

/**
 * Public found-items board. No sign-in needed.
 * Every response is built by publicItemView (an allow-list), and hidden details live
 * in a separate collection that this file never touches.
 */
const router = Router();

export const BOARD_STATUSES = ['in_custody', 'claim_in_progress'];
const PAGE = 18;

const POPULATE = [
  { path: 'category', select: 'name slug icon hidePhotos' },
  { path: 'foundBlock', select: 'name code type' },
  { path: 'office', select: 'name landmark opensAt closesAt' },
];

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Public counts for the home page: what's waiting at the desks, and what went home recently. */
router.get(
  '/summary',
  ah(async (_req, res) => {
    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    const [waiting, returned30d] = await Promise.all([
      Item.countDocuments({ status: { $in: BOARD_STATUSES } }),
      Item.countDocuments({ status: 'returned', returnedAt: { $gte: since } }),
    ]);
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ waiting, returned30d });
  })
);

router.get(
  '/',
  ah(async (req, res) => {
    const filter = { status: { $in: BOARD_STATUSES } };
    const q = String(req.query.q || '').trim().slice(0, 60);
    if (q) {
      const words = q.split(/\s+/).filter(Boolean).slice(0, 5);
      filter.$and = words.map((w) => {
        const rx = { $regex: escape(w), $options: 'i' };
        return { $or: [{ title: rx }, { description: rx }, { color: rx }, { brand: rx }, { detectedColor: rx }] };
      });
    }
    if (req.query.category && mongoose.isValidObjectId(req.query.category)) filter.category = req.query.category;
    if (req.query.block && mongoose.isValidObjectId(req.query.block)) filter.foundBlock = req.query.block;
    const days = Number(req.query.days);
    if (days > 0 && days <= 365) filter.foundAt = { $gte: new Date(Date.now() - days * 24 * 3600 * 1000) };

    // Cursor pagination on (foundAt, _id) for infinite scroll
    const cursor = String(req.query.cursor || '');
    if (cursor) {
      const [ts, id] = cursor.split('_');
      if (!mongoose.isValidObjectId(id) || Number.isNaN(Number(ts))) throw new HttpError(400, 'Invalid cursor.');
      const at = new Date(Number(ts));
      filter.$or = [{ foundAt: { $lt: at } }, { foundAt: at, _id: { $lt: id } }];
    }

    const items = await Item.find(filter).populate(POPULATE).sort({ foundAt: -1, _id: -1 }).limit(PAGE + 1);
    const more = items.length > PAGE;
    const page = items.slice(0, PAGE);
    const last = page[page.length - 1];
    res.json({
      items: page.map(publicItemView),
      nextCursor: more && last ? `${new Date(last.foundAt).getTime()}_${last._id}` : null,
    });
  })
);

/**
 * Search the board with a photo. The photo is analysed in memory and never stored.
 */
router.post(
  '/photo-search',
  photoSearchLimiter,
  imageUpload.single('photo'),
  ah(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'photo: add a photo to search with');
    const probe = await analyzePhoto(req.file.buffer);

    const items = await Item.find({ status: { $in: BOARD_STATUSES } }).select('_id').limit(2000);
    const ids = items.map((i) => i._id);
    const features = await VisionFeature.find({ item: { $in: ids } });

    const best = new Map();
    for (const f of features) {
      const s = photoSimilarity(probe, f);
      if (!s) continue;
      const key = String(f.item);
      if (!best.has(key) || s.score > best.get(key).score) best.set(key, s);
    }
    const ranked = [...best.entries()].sort((a, b) => b[1].score - a[1].score).slice(0, 12);
    const docs = await Item.find({ _id: { $in: ranked.map(([id]) => id) }, status: { $in: BOARD_STATUSES } }).populate(POPULATE);
    const byId = new Map(docs.map((d) => [String(d._id), d]));

    res.json({
      method: ranked[0]?.[1].method ?? null,
      results: ranked
        .filter(([id]) => byId.has(id))
        .map(([id, s]) => ({ similarity: Math.round(s.score * 100), item: publicItemView(byId.get(id)) })),
    });
  })
);

router.get(
  '/:id',
  ah(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Item not found.');
    const item = await Item.findOne({ _id: req.params.id, status: { $in: BOARD_STATUSES } }).populate(POPULATE);
    if (!item) throw new HttpError(404, 'This item is no longer on the board.');
    res.json({ item: publicItemView(item) });
  })
);

export default router;
