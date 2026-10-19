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
      auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
    });
  }
  return transporter;
}

/** Sends an email, or logs it to the console when SMTP is not configured (development). */
export async function sendMail({ to, subject, text }) {
  const t = getTransporter();
  if (!t) {
    console.log(`\n[mail:dev] to=${to}\nsubject: ${subject}\n${text}\n`);
    return { delivered: false };
  }
  await t.sendMail({ from: env.smtp.from, to, subject, text });
  return { delivered: true };
}
