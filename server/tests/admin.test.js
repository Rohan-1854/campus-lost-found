/**
 * Acceptance: "Unclaimed items age into the disposal queue at the configured interval",
 * plus disposal records, keeping items longer, admin campus setup and reports access.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { AUTH_COOKIE } from '../src/middleware/auth.js';
import { Block, Category, CustodyRecord, DisposalRecord, Item, SecurityOffice, Settings, User, getSettings } from '../src/models/index.js';
import { markUnclaimed } from '../src/services/ageing.js';

const DAY = 24 * 3600 * 1000;
let app;
let office;
let officer;
let admin;
let student;
let block;
let category;
let n = 0;

const cookie = (u) => `${AUTH_COOKIE}=${jwt.sign({ sub: String(u._id), role: u.role }, env.jwtSecret)}`;
const as = (u) => ({
  get: (p) => request(app).get(p).set('Cookie', cookie(u)),
  post: (p) => request(app).post(p).set('Cookie', cookie(u)),
  patch: (p) => request(app).patch(p).set('Cookie', cookie(u)),
  put: (p) => request(app).put(p).set('Cookie', cookie(u)),
});

async function storedItem(daysAgo, extra = {}) {
  n += 1;
  return Item.create({
    refCode: `LF-9998-${String(n).padStart(4, '0')}`,
    category: category._id,
    title: `Item ${n}`,
    foundBlock: block._id,
    foundAt: new Date(Date.now() - daysAgo * DAY),
    reporter: student._id,
    office: office._id,
    dropOffDeadline: new Date(),
    status: 'in_custody',
    custody: { receivedBy: officer._id, receivedAt: new Date(Date.now() - daysAgo * DAY), storageSlot: 'Shelf A' },
    ...extra,
  });
}

beforeAll(async () => {
  await connectDb();
  await mongoose.connection.db.dropDatabase();
  app = createApp();
  block = await Block.create({ name: 'CSE Block', code: 'CSE', type: 'academic', location: { lat: 31.25, lng: 75.7 } });
  office = await SecurityOffice.create({ name: 'Desk', block: block._id, location: { lat: 31.25, lng: 75.7 } });
  category = await Category.create({ name: 'Bag', slug: 'bag' });
  const base = { phone: '9999999999', department: 'CSE', registrationId: 'REG1' };
  officer = await User.create({ email: 'o@t.edu', name: 'Officer', role: 'security', office: office._id, ...base });
  admin = await User.create({ email: 'a@t.edu', name: 'Admin', role: 'admin', ...base });
  student = await User.create({ email: 's@t.edu', name: 'Student', role: 'student', ...base });
  await getSettings();
  await Settings.updateOne({ key: 'global' }, { $set: { unclaimedDays: 60 } });
});

afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
});

describe('unclaimed ageing and disposal', () => {
  let old;
  let fresh;
  let held;

  it('items past the configured period move to the disposal queue; newer ones stay', async () => {
    old = await storedItem(61);
    fresh = await storedItem(59);
    held = await storedItem(90, { holdUntil: new Date(Date.now() + 5 * DAY) });
    expect(await markUnclaimed()).toBe(1);
    expect((await Item.findById(old._id)).status).toBe('unclaimed');
    expect((await Item.findById(fresh._id)).status).toBe('in_custody');
    expect((await Item.findById(held._id)).status).toBe('in_custody');
    expect(await CustodyRecord.countDocuments({ item: old._id, action: 'marked_unclaimed' })).toBe(1);
  });

  it('the interval follows the setting', async () => {
    await Settings.updateOne({ key: 'global' }, { $set: { unclaimedDays: 30 } });
    expect(await markUnclaimed()).toBe(1); // the 59-day item now qualifies
    expect((await Item.findById(fresh._id)).status).toBe('unclaimed');
    await Settings.updateOne({ key: 'global' }, { $set: { unclaimedDays: 60 } });
  });

  it('unclaimed items leave the public board', async () => {
    const res = await request(app).get('/api/board');
    expect(res.body.items.map((i) => i._id)).not.toContain(String(old._id));
  });

  it('the officer sees the disposal queue for their office', async () => {
    const res = await as(officer).get('/api/desk/disposal');
    expect(res.status).toBe(200);
    expect(res.body.unclaimed.map((i) => i._id)).toEqual(expect.arrayContaining([String(old._id), String(fresh._id)]));
    expect((await as(student).get('/api/desk/disposal')).status).toBe(403);
  });

  it('donating needs a recipient, then leaves a permanent record', async () => {
    expect((await as(officer).post(`/api/desk/items/${old._id}/dispose`).send({ method: 'donated' })).status).toBe(400);
    const ok = await as(officer).post(`/api/desk/items/${old._id}/dispose`).send({ method: 'donated', recipient: 'Goonj NGO', note: 'Monthly donation run' });
    expect(ok.status).toBe(200);
    expect((await Item.findById(old._id)).status).toBe('disposed');
    expect(await DisposalRecord.countDocuments({ item: old._id })).toBe(1);
    expect(await CustodyRecord.countDocuments({ item: old._id, action: 'disposed' })).toBe(1);
    expect((await as(officer).post(`/api/desk/items/${old._id}/dispose`).send({ method: 'recycled' })).status).toBe(409);
  });

  it('an item can be kept on the board longer instead', async () => {
    const res = await as(officer).post(`/api/desk/items/${fresh._id}/hold`).send({ days: 14 });
    expect(res.status).toBe(200);
    expect((await Item.findById(fresh._id)).status).toBe('in_custody');
    expect(await markUnclaimed()).toBe(0); // the hold is respected
  });
});

describe('admin campus setup', () => {
  it('only admins can change campus setup', async () => {
    expect((await as(officer).get('/api/admin/campus')).status).toBe(403);
    expect((await as(admin).get('/api/admin/campus')).status).toBe(200);
  });

  it('adds a place and a security office, and validates hours', async () => {
    const b = await as(admin).post('/api/admin/blocks').send({ name: 'Mechanical Block', code: 'me', type: 'academic', location: { lat: 31.26, lng: 75.71 }, nearestOffice: String(office._id) });
    expect(b.status).toBe(201);
    expect(b.body.block.code).toBe('ME');
    const bad = await as(admin).post('/api/admin/offices').send({ name: 'Night desk', block: b.body.block._id, opensAt: '18:00', closesAt: '09:00', slotMinutes: 15, visitorsPerSlot: 2 });
    expect(bad.status).toBe(400);
    const good = await as(admin).post('/api/admin/offices').send({ name: 'Mech desk', block: b.body.block._id, opensAt: '09:00', closesAt: '17:00', slotMinutes: 20, visitorsPerSlot: 3 });
    expect(good.status).toBe(201);
  });

  it('cannot close an office that still holds items', async () => {
    const res = await as(admin).patch(`/api/admin/offices/${office._id}`).send({ active: false });
    expect(res.status).toBe(409);
  });

  it('updates the rules', async () => {
    const res = await as(admin).put('/api/admin/settings').send({ dropOffHours: 12, unclaimedDays: 45, handoverDataRetentionDays: 180, appointmentDaysAhead: 10 });
    expect(res.status).toBe(200);
    expect((await getSettings()).unclaimedDays).toBe(45);
  });
});

describe('reports', () => {
  it('admins get the reporting numbers; others are refused', async () => {
    const res = await as(admin).get('/api/admin/reports?days=90');
    expect(res.status).toBe(200);
    expect(res.body.headline.reported).toBeGreaterThan(0);
    expect(res.body.heatmap.grid).toHaveLength(7);
    expect((await as(officer).get('/api/admin/reports')).status).toBe(403);
  });
});
