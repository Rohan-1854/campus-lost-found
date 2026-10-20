/**
 * Claims, verification and handover: competing claims, challenge scoring,
 * "claim must pass verification before handover", and "handover requires the security role".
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
import { Block, Category, Claim, CustodyRecord, Handover, Item, PrivateDetail, SecurityOffice, User } from '../src/models/index.js';
import { encryptJson } from '../src/utils/crypto.js';
import { verificationOutcome } from '../src/services/claims.js';
import { purgeHandovers } from '../src/services/jobs.js';

let app;
let office;
let users;
let item;
let jpg;
const Q = [
  { question: 'How much cash was inside?', answer: '350' },
  { question: 'Which bank card?', answer: 'SBI' },
];

const cookie = (u) => `${AUTH_COOKIE}=${jwt.sign({ sub: String(u._id), role: u.role }, env.jwtSecret)}`;
const as = (u) => ({ get: (p) => request(app).get(p).set('Cookie', cookie(u)), post: (p) => request(app).post(p).set('Cookie', cookie(u)) });

async function firstSlot(u, itemId, n = 0) {
  const res = await as(u).get(`/api/claims/slots?item=${itemId}`);
  expect(res.status).toBe(200);
  return res.body.days.flatMap((d) => d.slots)[n].start;
}

beforeAll(async () => {
  await connectDb();
  await mongoose.connection.db.dropDatabase();
  app = createApp();
  const block = await Block.create({ name: 'CSE Block', code: 'CSE', type: 'academic', location: { lat: 31.25, lng: 75.7 } });
  // 24-hour office so tests pass at any time of day
  office = await SecurityOffice.create({ name: 'Desk', block: block._id, location: { lat: 31.25, lng: 75.7 }, opensAt: '00:00', closesAt: '23:59', slotMinutes: 15, visitorsPerSlot: 2 });
  const otherOffice = await SecurityOffice.create({ name: 'Other desk', block: block._id, location: { lat: 31.25, lng: 75.7 } });
  const category = await Category.create({ name: 'Wallet', slug: 'wallet' });
  const base = { phone: '9999999999', department: 'CSE' };
  users = {
    finder: await User.create({ email: 'f@t.edu', name: 'Finder', registrationId: 'F1', role: 'student', ...base }),
    owner: await User.create({ email: 'o@t.edu', name: 'Owner', registrationId: 'OWN1', role: 'student', ...base }),
    rival: await User.create({ email: 'r@t.edu', name: 'Rival', registrationId: 'R1', role: 'student', ...base }),
    officer: await User.create({ email: 'sec@t.edu', name: 'Officer', registrationId: 'S1', role: 'security', office: office._id, ...base }),
    otherOfficer: await User.create({ email: 'sec2@t.edu', name: 'Officer 2', registrationId: 'S2', role: 'security', office: otherOffice._id, ...base }),
    admin: await User.create({ email: 'a@t.edu', name: 'Admin', registrationId: 'A1', role: 'admin', ...base }),
  };
  item = await Item.create({
    refCode: 'LF-9999-0001',
    category: category._id,
    title: 'Brown wallet',
    foundBlock: block._id,
    foundAt: new Date(),
    reporter: users.finder._id,
    office: office._id,
    dropOffDeadline: new Date(Date.now() + 3600e3),
    status: 'in_custody',
  });
  await PrivateDetail.create({ item: item._id, sealed: encryptJson({ hiddenDetails: 'x', questions: Q }) });
  jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 200, g: 160, b: 120 } } }).jpeg().toBuffer();
});

afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
  await fs.rm(env.uploadDir, { recursive: true, force: true });
});

describe('verification scoring', () => {
  it('needs every answer right when there are 1 or 2 questions', () => {
    expect(verificationOutcome([{ passed: true }]).passed).toBe(true);
    expect(verificationOutcome([{ passed: true }, { passed: false }]).passed).toBe(false);
  });
  it('allows one wrong answer out of 3 or more', () => {
    expect(verificationOutcome([{ passed: true }, { passed: true }, { passed: false }]).passed).toBe(true);
    expect(verificationOutcome([{ passed: true }, { passed: false }, { passed: false }]).passed).toBe(false);
  });
  it('fails with no answers', () => {
    expect(verificationOutcome([]).passed).toBe(false);
  });
});

describe('claim, verify, hand over', () => {
  let ownerClaim;
  let rivalClaim;

  it('the finder cannot claim the item they found', async () => {
    const slot = await firstSlot(users.finder, item._id);
    const res = await as(users.finder).post('/api/claims').send({ item: String(item._id), slotStart: slot });
    expect(res.status).toBe(400);
  });

  it('two people can claim the same item (competing claims)', async () => {
    const slot = await firstSlot(users.owner, item._id);
    const a = await as(users.owner).post('/api/claims').send({ item: String(item._id), slotStart: slot });
    const b = await as(users.rival).post('/api/claims').send({ item: String(item._id), slotStart: slot });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    ownerClaim = a.body.claim._id;
    rivalClaim = b.body.claim._id;
    expect((await Item.findById(item._id)).status).toBe('claim_in_progress');
  });

  it('a full slot cannot be booked', async () => {
    const slot = await firstSlot(users.owner, item._id);
    const res = await as(users.admin).post('/api/claims').send({ item: String(item._id), slotStart: slot });
    expect(res.status).toBe(409); // 2 visitors per slot, both places taken
  });

  it('handover requires the security role', async () => {
    for (const u of [users.owner, users.admin]) {
      const res = await as(u).post(`/api/desk/claims/${ownerClaim}/handover`).field('code', '123456').attach('livePhoto', jpg, 'p.jpg');
      expect(res.status).toBe(403);
    }
  });

  it('an officer from another desk cannot act on it', async () => {
    const res = await as(users.otherOfficer).get(`/api/desk/claims/${ownerClaim}`);
    expect(res.status).toBe(403);
  });

  it('handover is refused before verification', async () => {
    expect((await as(users.officer).post(`/api/desk/claims/${ownerClaim}/handover-code`)).status).toBe(409);
    const res = await as(users.officer)
      .post(`/api/desk/claims/${ownerClaim}/handover`)
      .field({ code: '123456', name: 'Owner', registrationId: 'OWN1', phone: '9999999999', department: 'CSE' })
      .attach('livePhoto', jpg, 'p.jpg');
    expect(res.status).toBe(409);
  });

  it('a failed verification rejects that claim and keeps the item', async () => {
    const res = await as(users.officer)
      .post(`/api/desk/claims/${rivalClaim}/verify`)
      .send({ idChecked: true, results: Q.map((q, i) => ({ question: q.question, passed: i === 0 })) });
    expect(res.status).toBe(200);
    expect(res.body.outcome.passed).toBe(false);
    expect((await Claim.findById(rivalClaim)).status).toBe('rejected');
    expect((await Item.findById(item._id)).status).toBe('claim_in_progress'); // owner still has a visit
  });

  it('verification needs the ID card check and every question marked', async () => {
    const noId = await as(users.officer).post(`/api/desk/claims/${ownerClaim}/verify`).send({ results: [{ question: Q[0].question, passed: true }] });
    expect(noId.status).toBe(400);
    const partial = await as(users.officer).post(`/api/desk/claims/${ownerClaim}/verify`).send({ idChecked: true, results: [{ question: Q[0].question, passed: true }] });
    expect(partial.status).toBe(400);
  });

  it('a passed verification, then OTP handover, returns the item with a custody record', async () => {
    const v = await as(users.officer)
      .post(`/api/desk/claims/${ownerClaim}/verify`)
      .send({ idChecked: true, results: Q.map((q) => ({ question: q.question, passed: true })) });
    expect(v.body.outcome.passed).toBe(true);

    const code = (await as(users.officer).post(`/api/desk/claims/${ownerClaim}/handover-code`)).body.devOtp;
    expect(code).toMatch(/^\d{6}$/);
    // the owner can read it in the app; nobody else can
    expect((await as(users.owner).get(`/api/claims/${ownerClaim}`)).body.claim.handoverCode).toBe(code);
    expect((await as(users.rival).get(`/api/claims/${ownerClaim}`)).status).toBe(404);

    const wrong = await as(users.officer)
      .post(`/api/desk/claims/${ownerClaim}/handover`)
      .field({ code: code === '000000' ? '111111' : '000000', name: 'Owner', registrationId: 'OWN1', phone: '9999999999', department: 'CSE' })
      .attach('livePhoto', jpg, 'p.jpg');
    expect(wrong.status).toBe(400);

    const ok = await as(users.officer)
      .post(`/api/desk/claims/${ownerClaim}/handover`)
      .field({ code, name: 'Owner', registrationId: 'OWN1', phone: '9999999999', department: 'CSE', hostel: 'BH2', room: '12' })
      .attach('livePhoto', jpg, 'p.jpg');
    expect(ok.status).toBe(200);
    expect((await Item.findById(item._id)).status).toBe('returned');
    expect((await Claim.findById(ownerClaim)).status).toBe('completed');
    expect(await CustodyRecord.countDocuments({ item: item._id, action: 'handed_over' })).toBe(1);

    const raw = await mongoose.connection.db.collection('handovers').findOne({ item: item._id });
    expect(JSON.stringify(raw)).not.toContain('BH2'); // personal details are encrypted at rest
  });

  it('the item can only be handed over once', async () => {
    const again = await as(users.officer).post(`/api/desk/claims/${ownerClaim}/handover-code`);
    expect(again.status).toBe(409);
  });

  it('personal details and the live photo are purged after the retention period', async () => {
    await Handover.updateOne({ item: item._id }, { $set: { purgeAfter: new Date(Date.now() - 1000) } });
    expect(await purgeHandovers()).toBe(1);
    const res = await as(users.officer).get(`/api/desk/handovers/by-item/${item._id}`);
    expect(res.body.handover.purged).toBe(true);
    expect(res.body.handover.owner).toBeNull();
    expect(res.body.handover.livePhoto).toBeNull();
  });
});
