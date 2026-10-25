import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Block, Category, LostReport, MatchSuggestion } from '../models/index.js';
import { requireAuth } from '../middleware/auth.js';
import { lostLimiter } from '../middleware/limits.js';
import { ah, HttpError } from '../utils/http.js';
import { audit } from '../services/audit.js';
import { imageUpload, saveImage, deleteImage } from '../services/images.js';
import { enqueue, matchLostReport } from '../services/matching.js';
import { publicItemView } from '../serializers/item.js';
import { BOARD_STATUSES } from './board.js';

/** Owners describe what they lost; the matching engine suggests found items. */
const router = Router();
router.use(requireAuth);

const objectId = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');

const lostSchema = z
  .object({
    category: objectId,
    title: z.string().trim().min(3, 'Give the item a short name').max(80),
    description: z.string().trim().max(500).optional().default(''),
    color: z.string().trim().max(40).optional().default(''),
    brand: z.string().trim().max(40).optional().default(''),
    lostBlock: z.union([objectId, z.literal('')]).optional().default(''),
    lostSpot: z.string().trim().max(120).optional().default(''),
    lostFrom: z.coerce.date(),
    lostTo: z.coerce.date(),
  })
  .refine((d) => d.lostTo >= d.lostFrom, { message: 'must be after the start time', path: ['lostTo'] });

const ITEM_POP = [
  { path: 'category', select: 'name slug icon hidePhotos' },
  { path: 'foundBlock', select: 'name code type' },
  { path: 'office', select: 'name landmark opensAt closesAt' },
];

function lostView(r, matches = []) {
  return {
    _id: String(r._id),
    title: r.title,
    description: r.description,
    color: r.color,
    brand: r.brand,
    category: r.category && typeof r.category === 'object' ? { _id: String(r.category._id), name: r.category.name } : null,
    lostBlock: r.lostBlock && typeof r.lostBlock === 'object' ? { _id: String(r.lostBlock._id), name: r.lostBlock.name } : null,
    lostSpot: r.lostSpot,
    lostFrom: r.lostFrom,
    lostTo: r.lostTo,
    photos: (r.photos || []).map((p) => `/media/${p.path}`),
    status: r.status,
    lastMatchedAt: r.lastMatchedAt,
    createdAt: r.createdAt,
    matches,
  };
}

async function matchesFor(reportIds) {
  const suggestions = await MatchSuggestion.find({ lostReport: { $in: reportIds }, status: 'suggested' })
    .populate({ path: 'item', populate: ITEM_POP })
    .sort({ score: -1 });
  const out = new Map();
  for (const s of suggestions) {
    if (!s.item || !BOARD_STATUSES.includes(s.item.status)) continue;
    const key = String(s.lostReport);
    if (!out.has(key)) out.set(key, []);
    out.get(key).push({
      _id: String(s._id),
      score: Math.round(s.score * 100),
      reasons: s.reasons,
      item: publicItemView(s.item),
    });
  }
  return out;
}

router.post(
  '/',
  lostLimiter,
  imageUpload.fields([{ name: 'photos', maxCount: 3 }]),
  ah(async (req, res) => {
    if (!req.user.profileComplete) throw new HttpError(400, 'Complete your profile first.');
    const data = lostSchema.parse(req.body);
    if (data.lostFrom.getTime() > Date.now() + 5 * 60 * 1000) throw new HttpError(400, 'lostFrom: cannot be in the future');
    if (data.lostTo.getTime() > Date.now() + 5 * 60 * 1000) data.lostTo = new Date();

    const [category, block] = await Promise.all([
      Category.findOne({ _id: data.category, active: true }),
      data.lostBlock ? Block.findOne({ _id: data.lostBlock, active: true }) : null,
    ]);
    if (!category) throw new HttpError(400, 'category: not found');
    if (data.lostBlock && !block) throw new HttpError(400, 'lostBlock: not found');

    const open = await LostReport.countDocuments({ owner: req.user._id, status: { $in: ['open', 'matched'] } });
    if (open >= 10) throw new HttpError(400, 'You already have 10 open lost reports. Close some before adding more.');

    const saved = [];
    try {
      for (const f of req.files?.photos ?? []) saved.push(await saveImage(f.buffer, 'private', 'lost'));
      const report = await LostReport.create({
        owner: req.user._id,
        category: category._id,
        title: data.title,
        description: data.description,
        color: data.color,
        brand: data.brand,
        lostBlock: block?._id ?? null,
        lostSpot: data.lostSpot,
        lostFrom: data.lostFrom,
        lostTo: data.lostTo,
        photos: saved,
      });
      await audit(req, 'lost.reported', 'LostReport', report._id);

      // Run matching now (fast for a campus-sized board) so the owner sees results straight away.
      await enqueue(() => matchLostReport(report._id, { notify: false }));
      const fresh = await LostReport.findById(report._id).populate('category', 'name').populate('lostBlock', 'name');
      const m = await matchesFor([report._id]);
      res.status(201).json({ report: lostView(fresh, m.get(String(report._id)) ?? []) });
    } catch (err) {
      await Promise.all(saved.map((p) => deleteImage(p.path)));
      throw err;
    }
  })
);

router.get(
  '/mine',
  ah(async (req, res) => {
    const reports = await LostReport.find({ owner: req.user._id })
      .populate('category', 'name')
      .populate('lostBlock', 'name')
      .sort({ createdAt: -1 })
      .limit(30);
    const m = await matchesFor(reports.map((r) => r._id));
    res.json({ reports: reports.map((r) => lostView(r, m.get(String(r._id)) ?? [])) });
  })
);

async function ownReport(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Report not found.');
  const r = await LostReport.findOne({ _id: req.params.id, owner: req.user._id });
  if (!r) throw new HttpError(404, 'Report not found.');
  return r;
}

router.get(
  '/:id',
  ah(async (req, res) => {
    const r = await ownReport(req);
    await r.populate([{ path: 'category', select: 'name' }, { path: 'lostBlock', select: 'name' }]);
    const m = await matchesFor([r._id]);
    res.json({ report: lostView(r, m.get(String(r._id)) ?? []) });
  })
);

router.post(
  '/:id/rematch',
  ah(async (req, res) => {
    const r = await ownReport(req);
    await enqueue(() => matchLostReport(r._id, { notify: false }));
    const m = await matchesFor([r._id]);
    res.json({ matches: m.get(String(r._id)) ?? [] });
  })
);

const closeSchema = z.object({ reason: z.enum(['recovered', 'closed']).default('closed') });

router.post(
  '/:id/close',
  ah(async (req, res) => {
    const { reason } = closeSchema.parse(req.body ?? {});
    const r = await ownReport(req);
    r.status = reason;
    await r.save();
    await MatchSuggestion.updateMany({ lostReport: r._id, status: 'suggested' }, { $set: { status: 'dismissed' } });
    await audit(req, 'lost.closed', 'LostReport', r._id, { reason });
    res.json({ ok: true });
  })
);

router.post(
  '/matches/:id/dismiss',
  ah(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Match not found.');
    const s = await MatchSuggestion.findById(req.params.id).populate('lostReport', 'owner');
    if (!s || String(s.lostReport?.owner) !== String(req.user._id)) throw new HttpError(404, 'Match not found.');
    s.status = 'dismissed';
    await s.save();
    res.json({ ok: true });
  })
);

export default router;

// used by desk routes: lost reports suggested for one found item (staff view)
export async function lostMatchesForItem(itemId) {
  const s = await MatchSuggestion.find({ item: itemId, status: { $in: ['suggested', 'claimed'] } })
    .populate({ path: 'lostReport', populate: [{ path: 'owner', select: 'name registrationId email phone' }, { path: 'lostBlock', select: 'name' }] })
    .sort({ score: -1 })
    .limit(20);
  return s
    .filter((x) => x.lostReport)
    .map((x) => ({
      _id: String(x._id),
      score: Math.round(x.score * 100),
      reasons: x.reasons,
      status: x.status,
      lostReport: {
        _id: String(x.lostReport._id),
        title: x.lostReport.title,
        description: x.lostReport.description,
        lostBlock: x.lostReport.lostBlock?.name ?? null,
        lostFrom: x.lostReport.lostFrom,
        lostTo: x.lostReport.lostTo,
        owner: x.lostReport.owner
          ? { name: x.lostReport.owner.name, registrationId: x.lostReport.owner.registrationId, email: x.lostReport.owner.email }
          : null,
      },
    }));
}

