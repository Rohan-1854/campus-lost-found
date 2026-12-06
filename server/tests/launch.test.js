/**
 * Launch settings: college-email-only sign-in, people added by an admin, email failures,
 * refusing to run live without email, and the encryption key check.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connectDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { AUTH_COOKIE } from '../src/middleware/auth.js';
import { Block, SecurityOffice, User } from '../src/models/index.js';
import { KeyCheck, checkEncryptionKey } from '../src/services/keyCheck.js';
import { encryptJson } from '../src/utils/crypto.js';

let app;
let admin;
let office;
const asAdmin = () => ({
  post: (p) => request(app).post(p).set('Cookie', `${AUTH_COOKIE}=${jwt.sign({ sub: String(admin._id), v: 0 }, env.jwtSecret)}`),
  get: (p) => request(app).get(p).set('Cookie', `${AUTH_COOKIE}=${jwt.sign({ sub: String(admin._id), v: 0 }, env.jwtSecret)}`),
});

beforeAll(async () => {
  await connectDb();
  await mongoose.connection.db.dropDatabase();
  app = createApp();
  const block = await Block.create({ name: 'Main Gate', code: 'GATE1', type: 'other', location: { lat: 31.26, lng: 75.7 } });
  office = await SecurityOffice.create({ name: 'Main Gate Security Office', block: block._id, location: { lat: 31.26, lng: 75.7 } });
  admin = await User.create({ email: 'admin@lpu.in', name: 'Admin', registrationId: 'A1', phone: '9999999999', department: 'Admin', role: 'admin' });
});

afterAll(async () => {
  env.allowedEmailDomains.length = 0;
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
});

describe('who can sign in', () => {
  it('only college emails, once domains are set', async () => {
    env.allowedEmailDomains.splice(0, env.allowedEmailDomains.length, 'lpu.in');
    expect((await request(app).post('/api/auth/request-otp').send({ email: 'someone@gmail.com' })).status).toBe(400);
    expect((await request(app).post('/api/auth/request-otp').send({ email: 'student.12345@lpu.in' })).status).toBe(200);
  });

  it('a security guard the admin added can sign in with a personal email', async () => {
    const res = await asAdmin().post('/api/admin/users').send({ email: 'Guard.Singh@gmail.com', role: 'security', office: String(office._id) });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('security');
    const sent = await request(app).post('/api/auth/request-otp').send({ email: 'guard.singh@gmail.com' });
    expect(sent.status).toBe(200);
    const ok = await request(app).post('/api/auth/verify-otp').send({ email: 'guard.singh@gmail.com', code: sent.body.devOtp });
    expect(ok.status).toBe(200);
    expect(ok.body.user.role).toBe('security');
  });

  it('a security officer must be given an office', async () => {
    expect((await asAdmin().post('/api/admin/users').send({ email: 'x@gmail.com', role: 'security' })).status).toBe(400);
  });

  it('a disabled added person can no longer sign in from outside the college domain', async () => {
    await User.updateOne({ email: 'guard.singh@gmail.com' }, { $set: { isActive: false } });
    expect((await request(app).post('/api/auth/request-otp').send({ email: 'guard.singh@gmail.com' })).status).toBe(400);
  });

  it('the admin screen shows the email status', async () => {
    const res = await asAdmin().get('/api/admin/mail');
    expect(res.body).toMatchObject({ configured: false, allowedDomains: ['lpu.in'] });
  });
});

describe('live site safety', () => {
  const start = (extra) =>
    spawnSync(process.execPath, ['-e', "import('./src/config/env.js').then(()=>console.log('started'))"], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), ENCRYPTION_KEY: env.encryptionKey, SMTP_HOST: '', BREVO_API_KEY: '', MAIL_FROM: '', EXPOSE_DEV_OTP: 'false', ...extra },
      encoding: 'utf8',
    });

  it('refuses to run live without email (nobody could sign in)', () => {
    const r = start({});
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/Email is not set up/);
  });

  it('starts once email is set up', () => {
    expect(start({ BREVO_API_KEY: 'xkeysib-test', MAIL_FROM: 'Campus Lost & Found <lf@example.com>' }).stdout).toMatch(/started/);
  });

  it('needs the verified sender address', () => {
    expect(start({ BREVO_API_KEY: 'xkeysib-test' }).stderr).toMatch(/Set MAIL_FROM/);
  });

  it('refuses a short JWT_SECRET', () => {
    const r = start({ BREVO_API_KEY: 'xkeysib-test', MAIL_FROM: 'lf@example.com', JWT_SECRET: 'short' });
    expect(r.stderr).toMatch(/JWT_SECRET must be at least 32/);
  });
});

describe('encryption key check', () => {
  it('records the key on first start and accepts it afterwards', async () => {
    expect(await checkEncryptionKey()).toMatchObject({ ok: true, first: true });
    expect(await checkEncryptionKey()).toMatchObject({ ok: true, first: false });
  });

  it('notices when the database was set up with a different key', async () => {
    const original = (await KeyCheck.findById('encryption')).sealed;
    // A check value sealed with some other key
    const other = { ...encryptJson('campus-lost-found key check'), tag: Buffer.alloc(16).toString('base64') };
    await KeyCheck.updateOne({ _id: 'encryption' }, { $set: { sealed: other } });
    expect((await checkEncryptionKey()).ok).toBe(false);
    await KeyCheck.updateOne({ _id: 'encryption' }, { $set: { sealed: original } });
  });

});

describe('sending through Brevo', () => {
  it('sends the code over HTTPS with the verified sender', async () => {
    const { sendMail } = await import('../src/services/mail.js');
    const calls = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ messageId: '<1@brevo>' }), { status: 201 });
    };
    env.brevoApiKey = 'xkeysib-test';
    const from = env.smtp.from;
    env.smtp.from = 'Campus Lost & Found <lostfound@example.com>';
    try {
      await sendMail({ to: 'student@lpu.in', subject: 'Code 123456', text: 'Your sign-in code is 123456', code: '123456' });
    } finally {
      globalThis.fetch = realFetch;
      env.brevoApiKey = '';
      env.smtp.from = from;
    }
    expect(calls[0].url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(calls[0].init.headers['api-key']).toBe('xkeysib-test');
    const body = JSON.parse(calls[0].init.body);
    expect(body.sender).toEqual({ name: 'Campus Lost & Found', email: 'lostfound@example.com' });
    expect(body.to).toEqual([{ email: 'student@lpu.in' }]);
    expect(body.htmlContent).toContain('123456');
  });

  it('a refused email is reported, not ignored', async () => {
    const { sendMail } = await import('../src/services/mail.js');
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ message: 'sender not valid' }), { status: 400 });
    env.brevoApiKey = 'xkeysib-test';
    try {
      await expect(sendMail({ to: 'a@lpu.in', subject: 's', text: 't' })).rejects.toThrow(/sender not valid/);
    } finally {
      globalThis.fetch = realFetch;
      env.brevoApiKey = '';
    }
  });
});

describe('when the email service is down', () => {
  it('sign-in says so instead of pretending the code was sent', async () => {
    env.smtp.host = '127.0.0.1';
    env.smtp.port = 1;
    const res = await request(app).post('/api/auth/request-otp').send({ email: 'down@lpu.in' });
    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/could not send the email/);
  });
});
