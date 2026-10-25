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

/**
 * For edits: validate only the fields that were sent. (A schema's defaults would otherwise fill in
 * fields the admin didn't touch, e.g. hiding an item type would wipe its hints.)
 */
function sentFields(schema, body) {
  const data = schema.partial().parse(body ?? {});
  return Object.fromEntries(Object.entries(data).filter(([k]) => body && Object.prototype.hasOwnProperty.call(body, k)));
}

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
    const data = sentFields(blockSchema, req.body);
    if (data.code) data.code = data.code.toUpperCase();
    if (data.nearestOffice && !(await SecurityOffice.exists({ _id: data.nearestOffice }))) throw new HttpError(400, 'nearestOffice: not found');
    const block = await Block.findByIdAndUpdate(oid(req.params.id), { $set: data }, { returnDocument: 'after', runValidators: true });
    if (!block) throw new HttpError(404, 'Place not found.');
    await audit(req, 'campus.block_updated', 'Block', block._id, data);
    res.json({ block });
  })
);

// ---------- bulk import (CSV pasted or uploaded on the setup screen) ----------
function metres(a, b) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const TYPE_ALIASES = {
  academic: 'academic', block: 'academic', school: 'academic', department: 'academic', lab: 'academic', library: 'academic',
  administrative: 'administrative', admin: 'administrative', office: 'administrative',
  hostel: 'hostel', 'boys hostel': 'hostel', 'girls hostel': 'hostel', residence: 'hostel', apartment: 'hostel',
  mess: 'mess', canteen: 'food_court', food_court: 'food_court', 'food court': 'food_court', cafe: 'food_court', cafeteria: 'food_court',
  park: 'park', garden: 'park', ground: 'sports', parking: 'parking', sports: 'sports', stadium: 'sports', gym: 'sports',
  other: 'other', gate: 'other', hospital: 'other', auditorium: 'other', mall: 'other', shop: 'other',
};

const importRow = z.object({
  name: z.string().trim().min(2, 'name is missing').max(80),
  code: z.string().trim().min(1, 'code is missing').max(12).regex(/^[A-Za-z0-9-]+$/, 'code: letters, numbers and dashes only'),
  type: z.string().trim().optional().default('other'),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  office: z.string().trim().optional().default(''),
});

/**
 * Adds or updates many places at once. Rows are matched by code. When no office is given,
 * the nearest active security office by distance is assigned automatically.
 * With dryRun the result is a preview and nothing is saved.
 */
router.post(
  '/blocks/import',
  ah(async (req, res) => {
    const { rows, dryRun } = z.object({ rows: z.array(z.record(z.string(), z.any())).min(1).max(500), dryRun: z.boolean().optional().default(true) }).parse(req.body);
    const offices = await SecurityOffice.find({ active: true }).populate('block', 'code name');
    const findOffice = (v) => {
      const key = v.trim().toLowerCase();
      if (!key) return null;
      return offices.find((o) => o.name.toLowerCase() === key || o.block?.code?.toLowerCase() === key || o.name.toLowerCase().includes(key)) ?? undefined;
    };
    const existing = new Map((await Block.find().select('code')).map((b) => [b.code, b._id]));
    const seen = new Set();
    const result = rows.map((raw, i) => {
      const parsed = importRow.safeParse(raw);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const field = issue.path.join('.');
        return { line: i + 1, ok: false, error: issue.message.includes(field) ? issue.message : `${field}: ${issue.message}`, raw };
      }
      const r = parsed.data;
      const code = r.code.toUpperCase();
      if (seen.has(code)) return { line: i + 1, ok: false, error: `code ${code} appears twice in the list`, raw };
      seen.add(code);
      const type = TYPE_ALIASES[r.type.toLowerCase()] ?? (BLOCK_TYPES.includes(r.type) ? r.type : null);
      if (!type) return { line: i + 1, ok: false, error: `type "${r.type}" is not one of ${BLOCK_TYPES.join(', ')}`, raw };
      const location = { lat: r.lat, lng: r.lng };
      let office = findOffice(r.office);
      if (office === undefined) return { line: i + 1, ok: false, error: `no security office called "${r.office}"`, raw };
      let auto = false;
      if (!office && offices.length) {
        office = offices.reduce((best, o) => (metres(location, o.location) < metres(location, best.location) ? o : best));
        auto = true;
      }
      return {
        line: i + 1,
        ok: true,
        action: existing.has(code) ? 'update' : 'add',
        name: r.name,
        code,
        type,
        location,
        office: office ? { _id: office._id, name: office.name, auto, metres: Math.round(metres(location, office.location)) } : null,
      };
    });

    const good = result.filter((r) => r.ok);
    if (!dryRun && good.length) {
      for (const r of good) {
        await Block.updateOne(
          { code: r.code },
          { $set: { name: r.name, type: r.type, location: r.location, nearestOffice: r.office?._id ?? null, active: true } },
          { upsert: true, runValidators: true }
        );
      }
      await audit(req, 'campus.blocks_imported', 'Block', null, { added: good.filter((r) => r.action === 'add').length, updated: good.filter((r) => r.action === 'update').length });
    }
    res.json({
      dryRun,
      rows: result,
      summary: {
        add: good.filter((r) => r.action === 'add').length,
        update: good.filter((r) => r.action === 'update').length,
        errors: result.length - good.length,
      },
    });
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
  hidePhotos: z.boolean().optional().default(false),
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
    const data = sentFields(categorySchema, req.body);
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
