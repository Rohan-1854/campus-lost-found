/**
 * Monitoring: the health check tests the database, crash reports from the website are accepted
 * (and trimmed), and alerts for the same error are not repeated within 30 minutes.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { connectDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { resetAlerts, shouldSend } from '../src/services/alerts.js';

let app;

beforeAll(async () => {
  await connectDb();
  app = createApp();
});

afterAll(async () => {
  await mongoose.disconnect();
});

describe('health check', () => {
  it('says ok when the database answers', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, db: 'ok' });
  });
});

describe('crash reports from the website', () => {
  it('accepts a report without signing in', async () => {
    const res = await request(app)
      .post('/api/client-error')
      .send({ message: 'x is undefined', stack: 'at Page', path: '/board?q=wallet', digest: 'abc' });
    expect(res.status).toBe(204);
  });

  it('accepts junk without failing', async () => {
    const res = await request(app).post('/api/client-error').send({ message: { nested: true }, path: 42 });
    expect(res.status).toBe(204);
  });

  it('refuses reports sent from other websites', async () => {
    const res = await request(app).post('/api/client-error').set('Sec-Fetch-Site', 'cross-site').send({ message: 'x' });
    expect(res.status).toBe(403);
  });
});

describe('alert throttling', () => {
  it('sends the same error once per 30 minutes and counts the repeats', () => {
    resetAlerts();
    const t = Date.parse('2026-12-07T10:00:00Z');
    expect(shouldSend('a', t)).toBe(0);
    expect(shouldSend('a', t + 60_000)).toBe(-1);
    expect(shouldSend('a', t + 120_000)).toBe(-1);
    expect(shouldSend('b', t + 120_000)).toBe(0);
    expect(shouldSend('a', t + 31 * 60_000)).toBe(2);
  });

  it('sends at most 30 alerts a day', () => {
    resetAlerts();
    const t = Date.parse('2026-12-07T10:00:00Z');
    for (let i = 0; i < 30; i++) expect(shouldSend(`e${i}`, t)).toBe(0);
    expect(shouldSend('one-more', t)).toBe(-1);
    expect(shouldSend('one-more', Date.parse('2026-12-08T10:00:00Z'))).toBe(1);
  });
});
