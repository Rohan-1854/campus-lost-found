/**
 * Acceptance: "Private details never appear in any public response, proven exhaustively."
 *
 * Creates one item in EVERY status, each with hidden details containing a unique canary
 * string, then calls every endpoint a student or anonymous visitor can reach and asserts
 * that neither the canaries nor any private field name appear in the response.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';
import mongoose from 'mongoose';
import fs from 'node:fs/promises';
import { connectDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { AUTH_COOKIE } from '../src/middleware/auth.js';
import {
  Block,
  Category,
  Item,
  ITEM_STATUSES,
  LostReport,
  MatchSuggestion,
  PrivateDetail,
  SecurityOffice,
  User,
} from '../src/models/index.js';
import { encryptJson } from '../src/utils/crypto.js';
import { saveImage } from '../src/services/images.js';
import { matchLostReport } from '../src/services/matching.js';

const CANARY = 'CANARY-SECRET';
const PRIVATE_KEYS = ['hiddenDetails', 'questions', 'answer', 'sealed', 'privateDetails', 'locationPhoto', 'reporter', 'storageSlot', 'conditionNote', 'officerPhotos'];

let app;
let student;
let finder;
let officer;
const items = {};

const cookie = (u) => `${AUTH_COOKIE}=${jwt.sign({ sub: String(u._id), role: u.role }, env.jwtSecret)}`;

function assertNoLeak(body, where) {
  const text = JSON.stringify(body);
  expect(text, `${where} leaked a canary`).not.toContain(CANARY);
  for (const key of PRIVATE_KEYS) {
    expect(text, `${where} exposed "${key}"`).not.toMatch(new RegExp(`"${key}"\\s*:`));
  }
  expect(text, `${where} exposed a private photo path`).not.toContain('/media/private/');
}

beforeAll(async () => {
  await connectDb();
  await mongoose.connection.db.dropDatabase();
  app = createApp();

  const block = await Block.create({ name: 'CSE Block', code: 'CSE', type: 'academic', location: { lat: 31.25, lng: 75.7 } });
  const office = await SecurityOffice.create({ name: 'Desk', block: block._id, location: { lat: 31.25, lng: 75.7 } });
  const category = await Category.create({ name: 'Phone', slug: 'phone' });
  const base = { registrationId: 'R1', phone: '9999999999', department: 'CSE' };
  student = await User.create({ email: 's@test.edu', name: 'Owner Person', role: 'student', ...base });
  finder = await User.create({ email: 'f@test.edu', name: 'Finder Person', role: 'student', ...base });
  officer = await User.create({ email: 'o@test.edu', name: 'Officer', role: 'security', office: office._id, ...base });

  const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 20, g: 60, b: 200 } } }).jpeg().toBuffer();
  const pub = await saveImage(jpg, 'public', 'items');
  const priv = await saveImage(jpg, 'private', 'locations');

  for (const [i, status] of ITEM_STATUSES.entries()) {
    const item = await Item.create({
      refCode: `LF-9999-${String(i).padStart(4, '0')}`,
      category: category._id,
      title: `Blue phone ${status}`,
      color: 'Blue',
      foundBlock: block._id,
      foundAt: new Date(Date.now() - 3600 * 1000),
      finderPhotos: [{ ...pub, takenBy: 'finder' }],
      officerPhotos: [{ ...pub, takenBy: 'officer' }],
      locationPhoto: { ...priv, takenBy: 'finder' },
      reporter: finder._id,
      office: office._id,
      dropOffDeadline: new Date(Date.now() + 3600 * 1000),
      status,
      custody: { receivedBy: officer._id, receivedAt: new Date(), storageSlot: `${CANARY}-slot`, conditionNote: `${CANARY}-cond` },
    });
    await PrivateDetail.create({
      item: item._id,
      sealed: encryptJson({ hiddenDetails: `${CANARY}-${status}`, questions: [{ question: `${CANARY}-q`, answer: `${CANARY}-a` }] }),
    });
    items[status] = item;
  }

  // A lost report from the student so match suggestions exist for board items
  const report = await LostReport.create({
    owner: student._id,
    category: category._id,
    title: 'Blue phone',
    color: 'blue',
    lostBlock: block._id,
    lostFrom: new Date(Date.now() - 3 * 3600 * 1000),
    lostTo: new Date(),
  });
  await matchLostReport(report._id, { notify: false });
});

afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  await fs.rm(env.uploadDir, { recursive: true, force: true });
});

describe('private details never reach public responses', () => {
  it('board list, as anonymous and as a student', async () => {
    for (const c of [null, cookie(student)]) {
      const req = request(app).get('/api/board');
      const res = c ? await req.set('Cookie', c) : await req;
      expect(res.status).toBe(200);
      expect(res.body.items.length).toBeGreaterThan(0);
      assertNoLeak(res.body, 'GET /api/board');
    }
  });

  it('board search', async () => {
    const res = await request(app).get('/api/board?q=phone');
    expect(res.status).toBe(200);
    assertNoLeak(res.body, 'GET /api/board?q');
  });

  it.each(ITEM_STATUSES)('board item detail when status is %s', async (status) => {
    const res = await request(app).get(`/api/board/${items[status]._id}`);
    expect([200, 404]).toContain(res.status);
    assertNoLeak(res.body, `GET /api/board/:id (${status})`);
  });

  it('only in-custody and claim-in-progress items are public', async () => {
    const res = await request(app).get('/api/board');
    const statuses = new Set(res.body.items.map((i) => i.status));
    expect([...statuses].every((s) => ['in_custody', 'claim_in_progress'].includes(s))).toBe(true);
  });

  it('photo search', async () => {
    const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 20, g: 60, b: 200 } } }).jpeg().toBuffer();
    const res = await request(app).post('/api/board/photo-search').attach('photo', jpg, 'p.jpg');
    expect(res.status).toBe(200);
    expect(res.body.results.length).toBeGreaterThan(0);
    assertNoLeak(res.body, 'POST /api/board/photo-search');
  });

  it("owner's lost reports with match suggestions", async () => {
    const res = await request(app).get('/api/lost/mine').set('Cookie', cookie(student));
    expect(res.status).toBe(200);
    expect(res.body.reports[0].matches.length).toBeGreaterThan(0);
    assertNoLeak(res.body, 'GET /api/lost/mine');
  });

  it.each(ITEM_STATUSES)("finder's own view when status is %s", async (status) => {
    const res = await request(app).get(`/api/items/${items[status]._id}`).set('Cookie', cookie(finder));
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain(CANARY);
    expect(JSON.stringify(res.body)).not.toContain('/media/private/');
  });

  it.each(ITEM_STATUSES)('another student cannot open the item when status is %s', async (status) => {
    const res = await request(app).get(`/api/items/${items[status]._id}`).set('Cookie', cookie(student));
    expect(res.status).toBe(404);
  });

  it('students are refused on every staff endpoint', async () => {
    const id = items.in_custody._id;
    for (const path of [`/api/desk/items/${id}`, `/api/desk/items/${id}/matches`, `/api/items/${id}/matches`, '/api/desk/summary']) {
      const res = await request(app).get(path).set('Cookie', cookie(student));
      expect(res.status, path).toBe(403);
      assertNoLeak(res.body, path);
    }
  });

  it('private photos are refused to students and anonymous visitors', async () => {
    const path = `/media/${items.in_custody.locationPhoto.path}`;
    expect((await request(app).get(path)).status).toBe(403);
    expect((await request(app).get(path).set('Cookie', cookie(student))).status).toBe(403);
    expect((await request(app).get(path).set('Cookie', cookie(officer))).status).toBe(200);
  });

  it('hidden details are encrypted at rest', async () => {
    const raw = await mongoose.connection.db.collection('privatedetails').findOne({ item: items.in_custody._id });
    expect(JSON.stringify(raw)).not.toContain(CANARY);
  });

  it('security staff do see the hidden details', async () => {
    const res = await request(app).get(`/api/desk/items/${items.in_custody._id}`).set('Cookie', cookie(officer));
    expect(res.status).toBe(200);
    expect(res.body.item.privateDetails.hiddenDetails).toContain(CANARY);
  });

  it('match suggestions exist for public items only', async () => {
    const s = await MatchSuggestion.find().populate('item', 'status');
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((x) => ['in_custody', 'claim_in_progress'].includes(x.item.status))).toBe(true);
  });
});
