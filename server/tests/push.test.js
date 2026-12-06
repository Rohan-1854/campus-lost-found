/**
 * Phone alerts: turning them on and off, only real push services accepted, every notification
 * pushed, dead addresses cleaned up, and alerts stopped on "sign out everywhere".
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { connectDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { AUTH_COOKIE } from '../src/middleware/auth.js';
import { User } from '../src/models/index.js';
import { notify } from '../src/services/live.js';
import { PushSubscription, forgetPushKeys, isAllowedEndpoint, setPushSender } from '../src/services/push.js';

let app;
let alice;
let bob;
let sent = [];
const cookie = (u) => `${AUTH_COOKIE}=${jwt.sign({ sub: String(u._id), v: u.sessionVersion ?? 0 }, env.jwtSecret)}`;
const sub = (n) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/device-${n}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } });
const wait = () => new Promise((r) => setTimeout(r, 150));

beforeAll(async () => {
  await connectDb();
  await mongoose.connection.db.dropDatabase();
  forgetPushKeys();
  app = createApp();
  alice = await User.create({ email: 'alice@lpu.in', name: 'Alice', registrationId: 'R1', phone: '9000000001', department: 'CSE', role: 'student' });
  bob = await User.create({ email: 'bob@lpu.in', name: 'Bob', registrationId: 'R2', phone: '9000000002', department: 'CSE', role: 'student' });
});

beforeEach(async () => {
  sent = [];
  setPushSender(async (s, payload) => {
    if (s.endpoint.endsWith('gone')) throw Object.assign(new Error('Gone'), { statusCode: 410 });
    sent.push({ endpoint: s.endpoint, payload: JSON.parse(payload) });
  });
  await PushSubscription.deleteMany({});
});

afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
});

describe('phone alerts', () => {
  it('gives out a public key, the same one every time', async () => {
    const a = await request(app).get('/api/push/key');
    const b = await request(app).get('/api/push/key');
    expect(a.status).toBe(200);
    expect(a.body.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    expect(b.body.publicKey).toBe(a.body.publicKey);
  });

  it('needs sign-in to turn alerts on', async () => {
    const res = await request(app).post('/api/push/subscribe').send({ subscription: sub(1) });
    expect(res.status).toBe(401);
  });

  it('only accepts real push services', async () => {
    expect(isAllowedEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true);
    expect(isAllowedEndpoint('https://web.push.apple.com/x')).toBe(true);
    expect(isAllowedEndpoint('http://fcm.googleapis.com/x')).toBe(false);
    expect(isAllowedEndpoint('https://evil.example.com/x')).toBe(false);
    expect(isAllowedEndpoint('https://127.0.0.1/x')).toBe(false);
    const res = await request(app).post('/api/push/subscribe').set('Cookie', cookie(alice)).send({ subscription: { ...sub(1), endpoint: 'https://internal.example/x' } });
    expect(res.status).toBe(400);
  });

  it('pushes every notification to the person\'s devices, and only theirs', async () => {
    await request(app).post('/api/push/subscribe').set('Cookie', cookie(alice)).send({ subscription: sub(1) }).expect(200);
    await request(app).post('/api/push/subscribe').set('Cookie', cookie(alice)).send({ subscription: sub(2) }).expect(200);
    await request(app).post('/api/push/subscribe').set('Cookie', cookie(bob)).send({ subscription: sub(3) }).expect(200);
    await notify(alice._id, { kind: 'match', title: 'Possible match', body: 'A black wallet', link: '/lost/1' });
    await wait();
    expect(sent.map((s) => s.endpoint).sort()).toEqual([sub(1).endpoint, sub(2).endpoint]);
    expect(sent[0].payload).toMatchObject({ title: 'Possible match', body: 'A black wallet', link: '/lost/1', kind: 'match' });
  });

  it('a device that changes hands moves to the new person', async () => {
    await request(app).post('/api/push/subscribe').set('Cookie', cookie(alice)).send({ subscription: sub(1) });
    await request(app).post('/api/push/subscribe').set('Cookie', cookie(bob)).send({ subscription: sub(1) });
    expect(await PushSubscription.countDocuments({ user: alice._id })).toBe(0);
    expect(await PushSubscription.countDocuments({ user: bob._id })).toBe(1);
  });

  it('removes addresses the push service says are gone', async () => {
    await request(app).post('/api/push/subscribe').set('Cookie', cookie(alice)).send({ subscription: { ...sub(1), endpoint: 'https://fcm.googleapis.com/fcm/send/gone' } });
    await notify(alice._id, { title: 'Hi' });
    await wait();
    expect(await PushSubscription.countDocuments({ user: alice._id })).toBe(0);
  });

  it('turns off for one browser', async () => {
    await request(app).post('/api/push/subscribe').set('Cookie', cookie(alice)).send({ subscription: sub(1) });
    await request(app).post('/api/push/unsubscribe').send({ endpoint: sub(1).endpoint }).expect(200);
    expect(await PushSubscription.countDocuments({})).toBe(0);
  });

  it('keeps at most 10 devices per person', async () => {
    for (let i = 0; i < 12; i++) await request(app).post('/api/push/subscribe').set('Cookie', cookie(alice)).send({ subscription: sub(i) });
    expect(await PushSubscription.countDocuments({ user: alice._id })).toBe(10);
  });

  it('sign out everywhere stops all alerts', async () => {
    await request(app).post('/api/push/subscribe').set('Cookie', cookie(alice)).send({ subscription: sub(1) });
    await request(app).post('/api/auth/logout-all').set('Cookie', cookie(alice)).expect(200);
    expect(await PushSubscription.countDocuments({ user: alice._id })).toBe(0);
  });

  it('the test button says when no device is set up', async () => {
    const fresh = await User.findById(bob._id);
    const res = await request(app).post('/api/push/test').set('Cookie', cookie(fresh));
    expect(res.status).toBe(400);
  });
});
