import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

let transporter = null;

function getTransporter() {
  if (!env.smtp.host) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.port === 465,
      // Port 587 starts plain and must upgrade to an encrypted connection; refuse to send otherwise.
      requireTLS: env.smtp.port !== 465,
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
      connectionTimeout: 15_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transporter;
}

export const mailConfigured = () => Boolean(env.brevoApiKey || env.smtp.host);

/** "Campus Lost & Found <a@b.com>" -> { name, email } */
export function parseFrom(from) {
  const m = /^\s*"?([^"<]*?)"?\s*<([^<>\s]+)>\s*$/.exec(from);
  if (m) return { name: m[1].trim() || 'Campus Lost & Found', email: m[2] };
  return { name: 'Campus Lost & Found', email: from.trim() };
}

async function sendWithBrevo({ to, subject, html }) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env.brevoApiKey, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: parseFrom(env.smtp.from), to: [{ email: to }], subject, htmlContent: html }),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.status !== 201 && res.status !== 200) {
    let detail = '';
    try {
      detail = (await res.json()).message ?? '';
    } catch {
      // no body
    }
    throw new Error(`Brevo refused the email (${res.status}${detail ? `: ${detail}` : ''})`);
  }
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * A plain, readable HTML version of the text. Simple emails like this are the least likely to be
 * marked as spam. `code` (optional) is shown large so it is easy to read on a phone.
 */
function htmlFor(text, code) {
  const paragraphs = escapeHtml(text)
    .split('\n')
    .map((line) => (code && line.includes(code) ? line.replace(code, `<strong style="font-size:28px;letter-spacing:6px;color:#16213e">${code}</strong>`) : line))
    .map((line) => `<p style="margin:0 0 12px">${line || '&nbsp;'}</p>`)
    .join('');
  return `<!doctype html><html><body style="margin:0;background:#f4f5f7;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
<div style="max-width:520px;margin:24px auto;background:#ffffff;border-radius:12px;padding:24px;font-size:15px;line-height:1.5">
<p style="margin:0 0 16px;font-weight:bold;color:#16213e">Campus Lost &amp; Found</p>${paragraphs}
<p style="margin:16px 0 0;font-size:12px;color:#6b7280">You get this email because someone used this address on the campus lost-and-found website.</p>
</div></body></html>`;
}

/** Sends an email, or logs it to the console when SMTP is not configured (development). */
export async function sendMail({ to, subject, text, code }) {
  if (env.brevoApiKey) {
    await sendWithBrevo({ to, subject, html: htmlFor(text, code) });
    return { delivered: true };
  }
  const t = getTransporter();
  if (!t) {
    console.log(`\n[mail:dev] to=${to}\nsubject: ${subject}\n${text}\n`);
    return { delivered: false };
  }
  await t.sendMail({ from: env.smtp.from, to, subject, text, html: htmlFor(text, code) });
  return { delivered: true };
}

/** Checks the SMTP login works, without sending anything. */
export async function verifyMail() {
  if (env.brevoApiKey) {
    // Checks the key is valid without sending anything.
    try {
      const res = await fetch('https://api.brevo.com/v3/account', { headers: { 'api-key': env.brevoApiKey, accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
      return res.ok ? { ok: true } : { ok: false, error: `Brevo did not accept the API key (${res.status}).` };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }
  const t = getTransporter();
  if (!t) return { ok: false, error: 'SMTP_HOST is not set.' };
  try {
    await t.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}
