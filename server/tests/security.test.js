/**
 * Security regression tests: sign-in code guessing, sessions, cross-site requests,
 * office boundaries for officers, self-dealing, private photos and rate limits.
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
import { Block, Category, Claim, Item, LostReport, PrivateDetail, SecurityOffice, User } from '../src/models/index.js';
import { encryptJson } from '../src/utils/crypto.js';
import { saveImage } from '../src/services/images.js';

let app;
let users;
let offices;
let block;
let wallet;
let jpg;

const token = (u, v = 0) => jwt.sign({ sub: String(u._id), v }, env.jwtSecret);
const cookie = (u, v) => `${AUTH_COOKIE}=${token(u, v)}`;
const as = (u, v) => ({
  get: (p) => request(app).get(p).set('Cookie', cookie(u, v)),
  post: (p) => request(app).post(p).set('Cookie', cookie(u, v)),
  patch: (p) => request(app).patch(p).set('Cookie', cookie(u, v)),
});

async function makeItem(over = {}) {
  const n = String(Math.floor(Math.random() * 9000) + 1000);
  const item = await Item.create({
    refCode: `LF-9998-${n}`,
    category: wallet._id,
    title: 'Black wallet',
    foundBlock: block._id,
    foundAt: new Date(),
    reporter: users.finder._id,
    office: offices.a._id,
    dropOffDeadline: new Date(Date.now() + 3600e3),
    status: 'in_custody',
    finderPhotos: [{ path: 'public/items/x.jpg', takenBy: 'finder' }],
    ...over,
  });
  await PrivateDetail.create({ item: item._id, sealed: encryptJson({ hiddenDetails: 'two cards', questions: [{ question: 'Cash inside?', answer: '200' }] }) });
  return item;
}

beforeAll(async () => {
  await connectDb();
  await mongoose.connection.db.dropDatabase();
  app = createApp();
  block = await Block.create({ name: 'Block 34', code: 'B34', type: 'academic', location: { lat: 31.25, lng: 75.7 } });
  offices = {
    a: await SecurityOffice.create({ name: 'Main Gate', block: block._id, location: { lat: 31.25, lng: 75.7 }, opensAt: '00:00', closesAt: '23:59' }),
    b: await SecurityOffice.create({ name: 'Library', block: block._id, location: { lat: 31.25, lng: 75.7 }, opensAt: '00:00', closesAt: '23:59' }),
  };
  block.nearestOffice = offices.a._id;
  await block.save();
  wallet = await Category.create({ name: 'Wallet', slug: 'wallet', hidePhotos: true });
  const base = { phone: '9999999999', department: 'CSE' };
  users = {
    finder: await User.create({ email: 'finder@t.edu', name: 'Finder', registrationId: 'F1', ...base }),
    student: await User.create({ email: 'student@t.edu', name: 'Student', registrationId: 'S1', ...base }),
    officerA: await User.create({ email: 'oa@t.edu', name: 'Officer A', registrationId: 'OA', role: 'security', office: offices.a._id, ...base }),
    officerB: await User.create({ email: 'ob@t.edu', name: 'Officer B', registrationId: 'OB', role: 'security', office: offices.b._id, ...base }),
    admin: await User.create({ email: 'admin@t.edu', name: 'Admin', registrationId: 'AD', role: 'admin', ...base }),
  };
  jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 90, g: 60, b: 30 } } }).jpeg().toBuffer();
});

afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  await fs.rm(env.uploadDir, { recursive: true, force: true });
});

describe('sign-in codes', () => {
  it('many wrong guesses sent at the same moment still only get 5 tries', async () => {
    const email = 'guess@t.edu';
    const sent = await request(app).post('/api/auth/request-otp').send({ email });
    expect(sent.status).toBe(200);
    const right = sent.body.devOtp;
    const wrong = right === '000000' ? '111111' : '000000';
    await Promise.all(Array.from({ length: 25 }, () => request(app).post('/api/auth/verify-otp').send({ email, code: wrong })));
    const after = await request(app).post('/api/auth/verify-otp').send({ email, code: right });
    expect(after.status).toBe(429);
  });

  it('a code starts only one session', async () => {
    const email = 'once@t.edu';
    const { body } = await request(app).post('/api/auth/request-otp').send({ email });
    const [a, b] = await Promise.all([
      request(app).post('/api/auth/verify-otp').send({ email, code: body.devOtp }),
      request(app).post('/api/auth/verify-otp').send({ email, code: body.devOtp }),
    ]);
    expect([a.status, b.status].filter((s) => s === 200)).toHaveLength(1);
  });

  it('the session cookie is httpOnly and SameSite', async () => {
    const email = 'cookie@t.edu';
    const { body } = await request(app).post('/api/auth/request-otp').send({ email });
    const res = await request(app).post('/api/auth/verify-otp').send({ email, code: body.devOtp });
    const set = res.headers['set-cookie'].join(';');
    expect(set).toMatch(/HttpOnly/i);
    expect(set).toMatch(/SameSite=Lax/i);
  });
});

describe('sessions', () => {
  it('"sign out on all devices" ends every existing session', async () => {
    const u = await User.create({ email: 'multi@t.edu' });
    expect((await as(u).get('/api/auth/me')).body.user?.email).toBe('multi@t.edu');
    expect((await as(u).post('/api/auth/logout-all')).status).toBe(200);
    expect((await as(u).get('/api/auth/me')).body.user).toBeNull();
    expect((await as(u, 1).get('/api/auth/me')).body.user?.email).toBe('multi@t.edu');
  });

  it('a disabled account is signed out at once and cannot sign back in', async () => {
    const u = await User.create({ email: 'bad@t.edu' });
    const res = await as(users.admin).patch(`/api/admin/users/${u._id}/active`).send({ active: false });
    expect(res.status).toBe(200);
    expect((await as(u).get('/api/auth/me')).body.user).toBeNull();
    const { body } = await request(app).post('/api/auth/request-otp').send({ email: 'bad@t.edu' });
    expect((await request(app).post('/api/auth/verify-otp').send({ email: 'bad@t.edu', code: body.devOtp })).status).toBe(403);
  });

  it('admins cannot disable themselves, and students cannot disable anyone', async () => {
    expect((await as(users.admin).patch(`/api/admin/users/${users.admin._id}/active`).send({ active: false })).status).toBe(400);
    expect((await as(users.student).patch(`/api/admin/users/${users.finder._id}/active`).send({ active: false })).status).toBe(403);
  });

  it('session tokens never appear in user data sent to the browser', async () => {
    const res = await as(users.student).get('/api/auth/me');
    expect(res.body.user.sessionVersion).toBeUndefined();
  });

  it('a token signed with another algorithm or key is ignored', async () => {
    const forged = jwt.sign({ sub: String(users.admin._id), v: 0 }, 'not-the-secret');
    const res = await request(app).get('/api/admin/overview').set('Cookie', `${AUTH_COOKIE}=${forged}`);
    expect(res.status).toBe(401);
    const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: String(users.admin._id), v: 0 })).toString('base64url')}.`;
    expect((await request(app).get('/api/admin/overview').set('Cookie', `${AUTH_COOKIE}=${none}`)).status).toBe(401);
  });
});

describe('cross-site requests (CSRF)', () => {
  it('a form on another website cannot change anything', async () => {
    const res = await as(users.student).post('/api/auth/logout-all').set('Sec-Fetch-Site', 'cross-site');
    expect(res.status).toBe(403);
    const old = await as(users.student).post('/api/auth/logout-all').set('Origin', 'https://evil.example').set('Host', 'campus.example');
    expect(old.status).toBe(403);
  });

  it('the site itself and phones on the same Wi-Fi still work', async () => {
    const same = await as(users.student).post('/api/lost/matches/000000000000000000000000/dismiss').set('Sec-Fetch-Site', 'same-origin');
    expect(same.status).toBe(404);
    const lan = await as(users.student)
      .post('/api/lost/matches/000000000000000000000000/dismiss')
      .set('Origin', 'http://192.168.1.20:3000')
      .set('X-Forwarded-Host', '192.168.1.20:3000');
    expect(lan.status).toBe(404);
  });
});

describe('officers stay within their own office', () => {
  it('an officer cannot open hidden details of an item kept at another office', async () => {
    const item = await makeItem();
    expect((await as(users.officerA).get(`/api/desk/items/${item._id}`)).status).toBe(200);
    const other = await as(users.officerB).get(`/api/desk/items/${item._id}`);
    expect(other.status).toBe(403);
    expect(JSON.stringify(other.body)).not.toContain('two cards');
    expect((await as(users.officerB).get(`/api/desk/items/${item._id}/matches`)).status).toBe(403);
    expect((await as(users.officerB).get(`/api/items/${item._id}/matches`)).status).toBe(403);
    expect((await as(users.officerB).get(`/api/desk/handovers/by-item/${item._id}`)).status).toBe(403);
    expect((await as(users.officerB).post(`/api/desk/items/${item._id}/move`).send({ storageSlot: 'B1' })).status).toBe(403);
    expect((await as(users.admin).get(`/api/desk/items/${item._id}`)).status).toBe(200);
  });

  it('any desk can open an item that is still on its way, to receive it', async () => {
    const item = await makeItem({ status: 'awaiting_dropoff' });
    expect((await as(users.officerB).get(`/api/desk/items/${item._id}`)).status).toBe(200);
  });

  it('an officer cannot log in an item they reported themselves', async () => {
    const item = await makeItem({ status: 'awaiting_dropoff', reporter: users.officerA._id });
    const res = await as(users.officerA).post(`/api/desk/items/${item._id}/receive`).field({ storageSlot: 'A1' }).attach('officerPhotos', jpg, 'a.jpg');
    expect(res.status).toBe(403);
  });

  it('an officer cannot verify their own claim', async () => {
    const item = await makeItem({ status: 'claim_in_progress' });
    const claim = await Claim.create({ item: item._id, claimant: users.officerA._id });
    const res = await as(users.officerA)
      .post(`/api/desk/claims/${claim._id}/verify`)
      .send({ results: [{ question: 'Cash inside?', passed: true }], idChecked: true });
    expect(res.status).toBe(403);
    expect((await Claim.findById(claim._id)).status).toBe('scheduled');
  });
});

describe('photos', () => {
  it('ID card and wallet photos are not shown on the public board', async () => {
    const item = await makeItem();
    const res = await request(app).get(`/api/board/${item._id}`);
    expect(res.status).toBe(200);
    expect(res.body.item.photos).toEqual([]);
    expect(res.body.item.photosHidden).toBe(true);
    const staff = await as(users.officerA).get(`/api/desk/items/${item._id}`);
    expect(staff.body.item.photos.length).toBeGreaterThan(0);
  });

  it('the owner can see the photos on their own lost report, nobody else can', async () => {
    const photo = await saveImage(jpg, 'private', 'lost');
    await LostReport.create({
      owner: users.student._id,
      category: wallet._id,
      title: 'My wallet',
      lostFrom: new Date(Date.now() - 3600e3),
      lostTo: new Date(),
      photos: [photo],
    });
    expect((await as(users.student).get(`/media/${photo.path}`)).status).toBe(200);
    expect((await as(users.finder).get(`/media/${photo.path}`)).status).toBe(403);
    expect((await request(app).get(`/media/${photo.path}`)).status).toBe(403);
    expect((await as(users.officerA).get(`/media/${photo.path}`)).status).toBe(200);
  });

  it('paths that try to climb out of the photo folder are refused', async () => {
    const res = await as(users.admin).get('/media/private/..%2f..%2fpackage.json');
    expect([400, 403, 404]).toContain(res.status);
    expect(res.text).not.toContain('"dependencies"');
  });

  it('a "decompression bomb" image is refused instead of using up memory', async () => {
    const huge = await sharp({ create: { width: 10000, height: 6000, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png({ compressionLevel: 9 }).toBuffer();
    await expect(saveImage(huge, 'public', 'items')).rejects.toThrow();
  });
});

describe('rate limits', () => {
  it('one email gets at most 5 sign-in codes an hour', async () => {
    process.env.TEST_RATE_LIMITS = '1';
    try {
      const statuses = [];
      for (let i = 0; i < 7; i += 1) {
        const r = await request(app).post('/api/auth/request-otp').send({ email: 'flood@t.edu' });
        statuses.push(r.status === 429 ? r.body.error : r.status);
      }
      expect(statuses.at(-1)).toMatch(/Too many codes asked for this email/);
    } finally {
      delete process.env.TEST_RATE_LIMITS;
    }
  });
});

describe('admin edits', () => {
  it('hiding an item type keeps its hints and photo setting', async () => {
    const c = await Category.create({ name: 'ID card', slug: 'id-card', hidePhotos: true, verificationHints: ['Name printed on it'] });
    const res = await as(users.admin).patch(`/api/admin/categories/${c._id}`).send({ active: false });
    expect(res.status).toBe(200);
    const after = await Category.findById(c._id);
    expect(after.active).toBe(false);
    expect(after.verificationHints).toEqual(['Name printed on it']);
    expect(after.hidePhotos).toBe(true);
  });

  it('editing a hidden place does not bring it back by accident', async () => {
    const b = await Block.create({ name: 'Old block', code: 'OLD1', type: 'academic', location: { lat: 31, lng: 75 }, active: false });
    await as(users.admin).patch(`/api/admin/blocks/${b._id}`).send({ name: 'Old block (closed)' });
    expect((await Block.findById(b._id)).active).toBe(false);
  });
});

describe('public summary', () => {
  it('gives only two counts, no item details', async () => {
    const res = await request(app).get('/api/board/summary');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['returned30d', 'waiting']);
    expect(typeof res.body.waiting).toBe('number');
  });
});
