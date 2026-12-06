/**
 * Tells a person when the live site has a problem, so errors don't go unnoticed.
 *
 *   ALERT_EMAIL        who gets the alert emails (defaults to ADMIN_EMAIL). Sent through the same
 *                      Brevo/SMTP setup as the sign-in codes, so no extra account is needed.
 *   ALERT_WEBHOOK_URL  optional: a Discord, Slack or Google Chat incoming-webhook address, for a
 *                      message on your phone as well.
 *
 * The same error is reported at most once every 30 minutes, and at most 30 alerts a day, so a
 * broken page can't flood the inbox or use up the daily email allowance.
 */
import { env } from '../config/env.js';
import { mailConfigured, sendMail } from './mail.js';

const REPEAT_MS = 30 * 60 * 1000;
const DAILY_LIMIT = 30;

const lastSent = new Map(); // fingerprint -> time
const suppressed = new Map(); // fingerprint -> repeats not sent
let day = '';
let sentToday = 0;

export const alertEmail = () => (process.env.ALERT_EMAIL || process.env.ADMIN_EMAIL || '').trim();
const webhookUrl = () => (process.env.ALERT_WEBHOOK_URL || '').trim();
export const alertsConfigured = () => Boolean((alertEmail() && mailConfigured()) || webhookUrl());

/** Same error = same message and first line of the stack (so ids or times in the text don't matter much). */
function fingerprint(source, err) {
  const msg = String(err?.message ?? err).replace(/[0-9a-f]{24}|\d+/gi, '#');
  const where = String(err?.stack ?? '').split('\n')[1]?.trim() ?? '';
  return `${source}|${msg}|${where}`.slice(0, 500);
}

/** For tests. */
export function resetAlerts() {
  lastSent.clear();
  suppressed.clear();
  day = '';
  sentToday = 0;
}

/**
 * Decides whether this error should be sent now. Returns the number of earlier repeats that were
 * held back, or -1 to skip it.
 */
export function shouldSend(key, now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    sentToday = 0;
  }
  const last = lastSent.get(key);
  if ((last && now - last < REPEAT_MS) || sentToday >= DAILY_LIMIT) {
    suppressed.set(key, (suppressed.get(key) ?? 0) + 1);
    return -1;
  }
  const held = suppressed.get(key) ?? 0;
  suppressed.delete(key);
  lastSent.set(key, now);
  sentToday += 1;
  return held;
}

async function postWebhook(url, text) {
  // Discord reads "content", Slack and Google Chat read "text".
  await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, content: text.slice(0, 1900) }),
    signal: AbortSignal.timeout(10_000),
  });
}

/**
 * Reports a problem. Never throws, and returns straight away (sending happens in the background).
 * `source` says where it happened, `context` adds detail such as the request path (never personal data).
 */
export function reportError(source, err, context = {}) {
  console.error(`[${source}]`, err);
  if (env.isTest && !process.env.ALERTS_IN_TESTS) return;
  if (!alertsConfigured()) return;
  const held = shouldSend(fingerprint(source, err));
  if (held < 0) return;

  const site = process.env.WEB_ORIGIN || 'the site';
  const lines = [
    `The lost-and-found site (${site}) had an error.`,
    '',
    `Where: ${source}`,
    ...Object.entries(context).map(([k, v]) => `${k}: ${v}`),
    `What: ${err?.message ?? String(err)}`,
    `When: ${new Date().toLocaleString('en-IN', { timeZone: env.campusTz })}`,
    held ? `The same error happened ${held} more time(s) since the last alert.` : '',
    '',
    'Details for whoever fixes it:',
    String(err?.stack ?? '').split('\n').slice(0, 8).join('\n'),
    '',
    'The same error is reported at most once every 30 minutes. Server logs (Render > campus-lf-api > Logs) have the full story.',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '');
  const text = lines.join('\n');
  const subject = `Site error: ${String(err?.message ?? err).slice(0, 80)}`;

  const tasks = [];
  if (alertEmail() && mailConfigured()) tasks.push(sendMail({ to: alertEmail(), subject, text }));
  if (webhookUrl()) tasks.push(postWebhook(webhookUrl(), `${subject}\n${text}`));
  Promise.allSettled(tasks).then((results) => {
    for (const r of results) if (r.status === 'rejected') console.error('[alerts] could not send the alert:', r.reason?.message);
  });
}

/** Catches crashes that nothing else handled, reports them, and lets the host restart the server. */
export function watchProcess() {
  process.on('unhandledRejection', (reason) => reportError('unhandled promise', reason instanceof Error ? reason : new Error(String(reason))));
  process.on('uncaughtException', (err) => {
    reportError('crash', err);
    // Give the alert a moment to go out, then exit so Render starts a fresh server.
    setTimeout(() => process.exit(1), 3000).unref();
  });
}
