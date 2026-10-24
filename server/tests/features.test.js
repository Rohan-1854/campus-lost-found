/**
 * Research-backed features: tamper-evident record chains, registered QR stickers,
 * in-app notifications and the live update stream, and Hindi/Hinglish matching.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import http from 'node:http';
import { connectDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { AUTH_COOKIE } from '../src/middleware/auth.js';
import { AuditEntry, Belonging, Block, Category, CustodyRecord, Item, Notification, SecurityOffice, User, backfillChain, verifyChain } from '../src/models/index.js';
import { colourSimilarity, textSimilarity } from '../src/services/matching.js';
import { notify } from '../src/services/live.js';

let app;
let users;
let category;
let block;
let jpg;

const cookie = (u) => `${AUTH_COOKIE}=${jwt.sign({ sub: String(u._id), role: u.role }, env.jwtSecret)}`;
const as = (u) => ({
  get: (p) => request(app).get(p).set('Cookie', cookie(u)),
  post: (p) => request(app).post(p).set('Cookie', cookie(u)),
  del: (p) => request(app).delete(p).set('Cookie', cookie(u)),
});

beforeAll(async () => {
  await connectDb();
  await mongoose.connection.db.dropDatabase();
  app = createApp();
  block = await Block.create({ name: 'CSE Block', code: 'CSE', type: 'academic', location: { lat: 31.25, lng: 75.7 } });
  const office = await SecurityOffice.create({ name: 'Desk', block: block._id, location: { lat: 31.25, lng: 75.7 }, opensAt: '00:00', closesAt: '23:59' });
  block.nearestOffice = office._id;
  await block.save();
  category = await Category.create({ name: 'Bag', slug: 'bag' });
  const base = { phone: '9999999999', department: 'CSE', hostel: 'BH1', room: '101' };
  users = {
    owner: await User.create({ email: 'o@t.edu', name: 'Owner One', registrationId: 'OWN1', role: 'student', ...base }),
    finder: await User.create({ email: 'f@t.edu', name: 'Finder', registrationId: 'F1', role: 'student', ...base }),
    officer: await User.create({ email: 's@t.edu', name: 'Officer', registrationId: 'S1', role: 'security', office: office._id, ...base }),
    admin: await User.create({ email: 'a@t.edu', name: 'Admin', registrationId: 'A1', role: 'admin', ...base }),
  };
  jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 30, g: 30, b: 30 } } }).jpeg().toBuffer();
});

afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  await fs.rm(env.uploadDir, { recursive: true, force: true });
});

describe('tamper-evident record chain', () => {
  it('links every record to the one before it and verifies clean', async () => {
    for (let i = 0; i < 5; i += 1) await AuditEntry.create({ action: `test.${i}`, entity: 'Test', meta: { i, nested: { b: 2, a: 1 } } });
    const r = await verifyChain(AuditEntry);
    expect(r.ok).toBe(true);
    expect(r.count).toBeGreaterThanOrEqual(5);
    const docs = await AuditEntry.find().sort({ seq: 1 }).lean();
    for (let i = 1; i < docs.length; i += 1) expect(docs[i].prevHash).toBe(docs[i - 1].hash);
  });

  it('keeps a single unbroken chain when records are written at the same moment', async () => {
    await Promise.all(Array.from({ length: 12 }, (_, i) => AuditEntry.create({ action: `burst.${i}`, entity: 'Test' })));
    const r = await verifyChain(AuditEntry);
    expect(r.ok).toBe(true);
    const seqs = (await AuditEntry.find().sort({ seq: 1 }).lean()).map((d) => d.seq);
    expect(seqs).toEqual(seqs.map((_, i) => i + 1));
  });

  it('detects a record edited directly in the database', async () => {
    const victim = await AuditEntry.findOne({ action: 'test.2' }).lean();
    await AuditEntry.collection.updateOne({ _id: victim._id }, { $set: { action: 'test.tampered' } });
    const r = await verifyChain(AuditEntry);
    expect(r.ok).toBe(false);
    expect(r.brokenAt).toBe(victim.seq);
    await AuditEntry.collection.updateOne({ _id: victim._id }, { $set: { action: 'test.2' } });
    expect((await verifyChain(AuditEntry)).ok).toBe(true);
  });

  it('detects a deleted record', async () => {
    const victim = await AuditEntry.findOne({ action: 'test.3' }).lean();
    await AuditEntry.collection.deleteOne({ _id: victim._id });
    const r = await verifyChain(AuditEntry);
    expect(r.ok).toBe(false);
    await AuditEntry.collection.insertOne(victim);
    expect((await verifyChain(AuditEntry)).ok).toBe(true);
  });

  it('adds older unhashed records to the end of the chain', async () => {
    await CustodyRecord.collection.insertOne({ item: new mongoose.Types.ObjectId(), action: 'reported', note: 'legacy', at: new Date() });
    expect(await backfillChain(CustodyRecord)).toBe(1);
    const r = await verifyChain(CustodyRecord);
    expect(r.ok).toBe(true);
    expect(r.unchained).toBe(0);
  });

  it('is visible to admins only', async () => {
    const res = await as(users.admin).get('/api/admin/integrity');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect((await as(users.officer).get('/api/admin/integrity')).status).toBe(403);
  });
});

describe('registered belongings with QR stickers', () => {
  let tag;
  it('registers a belonging and gives it a readable tag code', async () => {
    const res = await as(users.owner).post('/api/tags').send({ category: String(category._id), title: 'Grey Wildcraft backpack', color: 'grey', brand: 'Wildcraft' });
    expect(res.status).toBe(201);
    tag = res.body.belonging;
    expect(tag.tagCode).toMatch(/^T[A-HJ-NP-Z2-9]{7}$/);
    const mine = await as(users.owner).get('/api/tags/mine');
    expect(mine.body.belongings).toHaveLength(1);
  });

  it('shows anyone who scans the sticker the item type but never the owner', async () => {
    const res = await request(app).get(`/api/tags/code/${tag.tagCode}`);
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/Owner One|OWN1|o@t\.edu|9999999999|BH1/);
    expect(res.body.tag.category.name).toBe('Bag');
    expect((await request(app).get('/api/tags/code/TZZZZZZZ')).status).toBe(404);
  });

  it('links a found report to the sticker and notifies the owner straight away', async () => {
    const res = await as(users.finder)
      .post('/api/items')
      .field('category', String(category._id))
      .field('title', 'Grey backpack')
      .field('foundBlock', String(block._id))
      .field('foundAt', new Date().toISOString())
      .field('hiddenDetails', 'Calculator in front pocket')
      .field('questions', JSON.stringify([{ question: 'What is in the front pocket?', answer: 'calculator' }]))
      .field('tagCode', tag.tagCode)
      .attach('photos', jpg, 'a.jpg')
      .attach('locationPhoto', jpg, 'b.jpg');
    expect(res.status).toBe(201);
    const item = await Item.findById(res.body.item._id);
    expect(String(item.belonging)).toBe(String(tag._id));
    await new Promise((r) => setTimeout(r, 50));
    const notes = await Notification.find({ user: users.owner._id, kind: 'tag' });
    expect(notes).toHaveLength(1);
    expect(notes[0].title).toContain('Grey Wildcraft backpack');
    // The desk sees who registered it
    const desk = await as(users.officer).get(`/api/desk/items/${item._id}`);
    expect(desk.body.item.registeredTag.ownerName).toBe('Owner One');
    // The finder's own view does not
    const mine = await as(users.finder).get(`/api/items/${item._id}`);
    expect(JSON.stringify(mine.body)).not.toMatch(/Owner One|OWN1/);
  });

  it('files a lost report in one tap and only for the owner', async () => {
    expect((await as(users.finder).post(`/api/tags/${tag._id}/lost`)).status).toBe(404);
    const res = await as(users.owner).post(`/api/tags/${tag._id}/lost`);
    expect(res.status).toBe(201);
    const again = await as(users.owner).post(`/api/tags/${tag._id}/lost`);
    expect(again.body.lostReport).toBe(res.body.lostReport);
    const b = await Belonging.findById(tag._id);
    expect(b.status).toBe('lost');
  });
});

describe('notifications and live updates', () => {
  it('lists, counts and marks notifications read for their owner only', async () => {
    await notify(users.finder._id, { kind: 'info', title: 'Hello finder' });
    const list = await as(users.finder).get('/api/notifications');
    expect(list.body.unread).toBeGreaterThanOrEqual(1);
    const id = list.body.notifications[0]._id;
    await as(users.owner).post(`/api/notifications/${id}/read`);
    expect((await Notification.findById(id)).readAt).toBeNull();
    await as(users.finder).post(`/api/notifications/${id}/read`);
    expect((await Notification.findById(id)).readAt).not.toBeNull();
    await as(users.finder).post('/api/notifications/read-all');
    expect((await as(users.finder).get('/api/notifications')).body.unread).toBe(0);
  });

  it('streams a change ping and personal notifications to a signed-in browser', async () => {
    expect((await request(app).get('/api/events')).status).toBe(401);
    const server = app.listen(0);
    const port = server.address().port;
    const received = [];
    const req = http.get({ port, path: '/api/events', headers: { Cookie: cookie(users.owner) } }, (res) => {
      expect(res.headers['content-type']).toContain('text/event-stream');
      res.setEncoding('utf8');
      res.on('data', (chunk) => received.push(chunk));
    });
    await new Promise((r) => setTimeout(r, 150));
    await as(users.owner).post('/api/tags').send({ category: String(category._id), title: 'Blue bottle' });
    await notify(users.owner._id, { kind: 'match', title: 'Possible match' });
    await notify(users.finder._id, { kind: 'match', title: 'Not for owner' });
    await new Promise((r) => setTimeout(r, 400));
    req.destroy();
    server.close();
    const text = received.join('');
    expect(text).toContain('event: hello');
    expect(text).toContain('event: changed');
    expect(text).toContain('Possible match');
    expect(text).not.toContain('Not for owner');
  });
});

describe('bulk import of campus places', () => {
  const rows = [
    { name: 'Block 34', code: 'b34', type: 'Academic', lat: '31.2553', lng: '75.7049', office: '' },
    { name: 'Boys Hostel 1', code: 'BH1', type: 'boys hostel', lat: '31.2591', lng: '75.7031', office: 'Desk' },
    { name: 'Broken row', code: 'X1', type: 'academic', lat: 'abc', lng: '75.7', office: '' },
    { name: 'Odd type', code: 'X2', type: 'spaceship', lat: '31.25', lng: '75.7', office: '' },
    { name: 'Duplicate', code: 'B34', type: 'academic', lat: '31.25', lng: '75.7', office: '' },
  ];
  it('previews without saving and explains problems row by row', async () => {
    const res = await as(users.admin).post('/api/admin/blocks/import').send({ rows, dryRun: true });
    expect(res.status).toBe(200);
    expect(res.body.summary).toEqual({ add: 2, update: 0, errors: 3 });
    expect(res.body.rows[0].office.auto).toBe(true);
    expect(res.body.rows[1].type).toBe('hostel');
    expect(res.body.rows[2].error).toMatch(/lat/);
    expect(res.body.rows[3].error).toMatch(/spaceship/);
    expect(res.body.rows[4].error).toMatch(/twice/);
    expect(await Block.countDocuments({ code: 'B34' })).toBe(0);
  });
  it('imports, then updates by code on a second run', async () => {
    await as(users.admin).post('/api/admin/blocks/import').send({ rows: rows.slice(0, 2), dryRun: false });
    const b = await Block.findOne({ code: 'B34' });
    expect(b.nearestOffice).not.toBeNull();
    const again = await as(users.admin).post('/api/admin/blocks/import').send({ rows: [{ ...rows[0], name: 'Block 34 (CSE)' }], dryRun: false });
    expect(again.body.summary.update).toBe(1);
    expect((await Block.findOne({ code: 'B34' })).name).toBe('Block 34 (CSE)');
  });
  it('is for admins only', async () => {
    expect((await as(users.officer).post('/api/admin/blocks/import').send({ rows, dryRun: true })).status).toBe(403);
  });
});

describe('Hindi and Hinglish descriptions', () => {
  it('matches common Hindi words to English ones', () => {
    expect(textSimilarity('kala batua', 'black leather wallet')).toBeGreaterThan(0.6);
    expect(textSimilarity('chabi', 'bunch of keys')).toBeGreaterThan(0.4);
    expect(textSimilarity('neela chashma', 'blue spectacles')).toBeGreaterThan(0.6);
    expect(colourSimilarity('neela', 'navy')).toBe(1);
    expect(colourSimilarity('laal', 'maroon')).toBe(1);
  });
});
