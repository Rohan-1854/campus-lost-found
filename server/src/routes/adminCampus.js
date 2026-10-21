import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { BLOCK_TYPES, Block, Category, Item, SecurityOffice, Settings, getSettings } from '../models/index.js';
import { requireRole } from '../middleware/auth.js';
import { ah, HttpError } from '../utils/http.js';
import { audit } from '../services/audit.js';

/** Campus setup for admins: places, security offices, categories and the rules. */
const router = Router();
router.use(requireRole('admin'));

const id = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id');
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time like 09:00');
const coords = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

function oid(v) {
  if (!mongoose.isValidObjectId(v)) throw new HttpError(404, 'Not found.');
  return v;
}

// ---------- everything in one call for the setup screen ----------
router.get(
  '/campus',
  ah(async (_req, res) => {
    const [blocks, offices, categories, settings] = await Promise.all([
      Block.find().populate('nearestOffice', 'name').sort({ type: 1, name: 1 }),
      SecurityOffice.find().populate('block', 'name code').sort({ name: 1 }),
      Category.find().sort({ name: 1 }),
      getSettings(),
    ]);
    res.json({ blocks, offices, categories, settings, blockTypes: BLOCK_TYPES });
  })
);

// ---------- places ----------
const blockSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(1).max(12).regex(/^[A-Za-z0-9-]+$/, 'Letters, numbers and dashes only'),
  type: z.enum(BLOCK_TYPES),
  location: coords,
  nearestOffice: id.nullable(),
  active: z.boolean().optional().default(true),
});

router.post(
  '/blocks',
  ah(async (req, res) => {
    const data = blockSchema.parse(req.body);
    if (data.nearestOffice && !(await SecurityOffice.exists({ _id: data.nearestOffice }))) throw new HttpError(400, 'nearestOffice: not found');
    const block = await Block.create({ ...data, code: data.code.toUpperCase() });
    await audit(req, 'campus.block_created', 'Block', block._id, { name: block.name });
    res.status(201).json({ block });
  })
);

router.patch(
  '/blocks/:id',
  ah(async (req, res) => {
    const data = blockSchema.partial().parse(req.body);
    if (data.code) data.code = data.code.toUpperCase();
    if (data.nearestOffice && !(await SecurityOffice.exists({ _id: data.nearestOffice }))) throw new HttpError(400, 'nearestOffice: not found');
    const block = await Block.findByIdAndUpdate(oid(req.params.id), { $set: data }, { returnDocument: 'after', runValidators: true });
    if (!block) throw new HttpError(404, 'Place not found.');
    await audit(req, 'campus.block_updated', 'Block', block._id, data);
    res.json({ block });
  })
);

// ---------- security offices ----------
const officeSchema = z
  .object({
    name: z.string().trim().min(3).max(80),
    block: id,
    landmark: z.string().trim().max(160).optional().default(''),
    phone: z.string().trim().max(20).optional().default(''),
    opensAt: time,
    closesAt: time,
    slotMinutes: z.coerce.number().int().min(5).max(120),
    visitorsPerSlot: z.coerce.number().int().min(1).max(20),
    active: z.boolean().optional().default(true),
  })
  .refine((o) => o.opensAt < o.closesAt, { message: 'must be after the opening time', path: ['closesAt'] });

router.post(
  '/offices',
  ah(async (req, res) => {
    const data = officeSchema.parse(req.body);
    const block = await Block.findById(data.block);
    if (!block) throw new HttpError(400, 'block: not found');
    const office = await SecurityOffice.create({ ...data, location: block.location });
    await audit(req, 'campus.office_created', 'SecurityOffice', office._id, { name: office.name });
    res.status(201).json({ office });
  })
);

router.patch(
  '/offices/:id',
  ah(async (req, res) => {
    const office = await SecurityOffice.findById(oid(req.params.id));
    if (!office) throw new HttpError(404, 'Office not found.');
    const merged = officeSchema.parse({ ...office.toObject(), block: String(office.block), ...req.body });
    if (merged.active === false) {
      const holding = await Item.countDocuments({ office: office._id, status: { $in: ['awaiting_dropoff', 'in_custody', 'claim_in_progress', 'unclaimed'] } });
      if (holding > 0) throw new HttpError(409, `This office still holds ${holding} item(s). Move them before closing it.`);
    }
    const block = await Block.findById(merged.block);
    if (!block) throw new HttpError(400, 'block: not found');
    Object.assign(office, merged, { location: block.location });
    await office.save();
    await audit(req, 'campus.office_updated', 'SecurityOffice', office._id, req.body);
    res.json({ office });
  })
);

// ---------- categories ----------
const categorySchema = z.object({
  name: z.string().trim().min(2).max(40),
  verificationHints: z.array(z.string().trim().min(2).max(80)).max(8).optional().default([]),
  active: z.boolean().optional().default(true),
});
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

router.post(
  '/categories',
  ah(async (req, res) => {
    const data = categorySchema.parse(req.body);
    const category = await Category.create({ ...data, slug: slugify(data.name) });
    await audit(req, 'campus.category_created', 'Category', category._id, { name: category.name });
    res.status(201).json({ category });
  })
);

router.patch(
  '/categories/:id',
  ah(async (req, res) => {
    const data = categorySchema.partial().parse(req.body);
    const category = await Category.findByIdAndUpdate(oid(req.params.id), { $set: data }, { returnDocument: 'after' });
    if (!category) throw new HttpError(404, 'Category not found.');
    await audit(req, 'campus.category_updated', 'Category', category._id, data);
    res.json({ category });
  })
);

// ---------- rules ----------
const settingsSchema = z.object({
  dropOffHours: z.coerce.number().int().min(1).max(168),
  unclaimedDays: z.coerce.number().int().min(7).max(365),
  handoverDataRetentionDays: z.coerce.number().int().min(30).max(3650),
  appointmentDaysAhead: z.coerce.number().int().min(1).max(30),
});

router.put(
  '/settings',
  ah(async (req, res) => {
    const data = settingsSchema.parse(req.body);
    await getSettings();
    const settings = await Settings.findOneAndUpdate({ key: 'global' }, { $set: data }, { returnDocument: 'after' });
    await audit(req, 'campus.settings_updated', 'Settings', settings._id, data);
    res.json({ settings });
  })
);

export default router;
