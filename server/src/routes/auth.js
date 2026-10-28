import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env.js';
import { Otp, User } from '../models/index.js';
import { randomOtp } from '../utils/crypto.js';
import { withLock } from '../utils/lock.js';
import { ah, HttpError } from '../utils/http.js';
import { sendMail } from '../services/mail.js';
import { audit } from '../services/audit.js';
import { issueSession, clearSession, requireAuth, revokeSessions } from '../middleware/auth.js';
import { otpIpLimiter, otpSendEmailLimiter, otpVerifyEmailLimiter } from '../middleware/limits.js';

const router = Router();

const OTP_TTL_MIN = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_SECONDS = 45;

const emailSchema = z.object({ email: z.string().trim().toLowerCase().max(200).email() });

/**
 * Who may sign in: college email domains (ALLOWED_EMAIL_DOMAINS), single addresses in
 * ALLOWED_EMAILS / ADMIN_EMAIL, and anyone an admin has added by hand (for example security
 * staff who have no college email).
 */
async function emailAllowed(email) {
  if (env.allowedEmailDomains.length === 0) return true;
  if (env.allowedEmailDomains.includes(email.split('@')[1])) return true;
  if (env.allowedEmails.includes(email)) return true;
  return Boolean(await User.exists({ email, isActive: true, addedByAdmin: true }));
}

router.post(
  '/request-otp',
  otpIpLimiter,
  otpSendEmailLimiter,
  ah(async (req, res) => {
    const { email } = emailSchema.parse(req.body);
    if (!(await emailAllowed(email))) {
      throw new HttpError(
        400,
        `Use your college email (${env.allowedEmailDomains.map((d) => '@' + d).join(', ')}).`
      );
    }

    const recent = await Otp.findOne({ email, purpose: 'login', usedAt: null }).sort({
      createdAt: -1,
    });
    if (recent && Date.now() - recent.createdAt.getTime() < OTP_RESEND_SECONDS * 1000) {
      throw new HttpError(429, `Wait ${OTP_RESEND_SECONDS} seconds before asking for a new code.`);
    }

    const code = randomOtp(6);
    await Otp.deleteMany({ email, purpose: 'login' });
    await Otp.create({
      email,
      purpose: 'login',
      codeHash: await bcrypt.hash(code, 10),
      expiresAt: new Date(Date.now() + OTP_TTL_MIN * 60 * 1000),
    });

    try {
      await sendMail({
        to: email,
        code,
        subject: `Your Campus Lost & Found sign-in code: ${code}`,
        text: `Your sign-in code is ${code}\nIt expires in ${OTP_TTL_MIN} minutes. Do not share this sign-in code with anyone.\nIf you did not try to sign in, you can ignore this email.`,
      });
    } catch (err) {
      console.error('[mail] sign-in code not sent:', err.message);
      await Otp.deleteMany({ email, purpose: 'login' });
      throw new HttpError(503, 'We could not send the email just now. Try again in a minute.');
    }

    res.json({
      message: `We sent a 6-digit code to ${email}.`,
      ...(env.exposeDevOtp ? { devOtp: code } : {}),
    });
  })
);

const verifySchema = emailSchema.extend({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });

/** Checks a sign-in code and uses it up. Throws if it is wrong, expired or out of tries. */
async function checkLoginCode(email, code) {
  const latest = await Otp.findOne({ email, purpose: 'login', usedAt: null }).sort({ createdAt: -1 }).select('_id expiresAt attempts');
  if (!latest || latest.expiresAt < new Date()) {
    throw new HttpError(400, 'This code has expired. Ask for a new one.');
  }
  // Count the attempt BEFORE checking, in one atomic step. Checking first and counting after
  // would let many guesses sent at the same moment all pass the "attempts left" check.
  const counted = await Otp.updateOne(
    { _id: latest._id, usedAt: null, attempts: { $lt: OTP_MAX_ATTEMPTS } },
    { $inc: { attempts: 1 } }
  );
  if (counted.modifiedCount !== 1) throw new HttpError(429, 'Too many wrong attempts. Ask for a new code.');
  const otp = await Otp.findById(latest._id);
  const ok = await bcrypt.compare(code, otp.codeHash);
  if (!ok) {
    const left = OTP_MAX_ATTEMPTS - otp.attempts;
    throw new HttpError(400, left > 0 ? `That code is wrong. ${left} attempt${left === 1 ? '' : 's'} left.` : 'That code is wrong. Ask for a new code.');
  }
  // Use it up atomically too, so one code can never start two sessions.
  const used = await Otp.updateOne({ _id: otp._id, usedAt: null }, { $set: { usedAt: new Date() } });
  if (used.modifiedCount !== 1) throw new HttpError(400, 'This code has already been used. Ask for a new one.');
}

router.post(
  '/verify-otp',
  otpIpLimiter,
  otpVerifyEmailLimiter,
  ah(async (req, res) => {
    const { email, code } = verifySchema.parse(req.body);
    await withLock(`otp:${email}`, () => checkLoginCode(email, code));

    let user = await User.findOne({ email });
    const isNew = !user;
    if (!user) user = await User.create({ email });
    if (!user.isActive) throw new HttpError(403, 'This account is disabled. Contact the admin office.');
    user.lastLoginAt = new Date();
    await user.save();

    issueSession(res, user);
    req.user = user;
    await audit(req, isNew ? 'user.registered' : 'user.signed_in', 'User', user._id);
    res.json({ user });
  })
);

router.get('/me', (req, res) => {
  res.json({ user: req.user ?? null });
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  registrationId: z.string().trim().min(3).max(30),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{10,15}$/, 'Enter a valid phone number'),
  department: z.string().trim().min(2).max(80),
  hostel: z.string().trim().max(60).optional().default(''),
  room: z.string().trim().max(20).optional().default(''),
});

router.patch(
  '/me',
  requireAuth,
  ah(async (req, res) => {
    const data = profileSchema.parse(req.body);
    Object.assign(req.user, data);
    await req.user.save();
    await audit(req, 'user.profile_updated', 'User', req.user._id);
    res.json({ user: req.user });
  })
);

router.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

/** Signs this person out on every phone and computer (for a lost phone, or a shared laptop). */
router.post(
  '/logout-all',
  requireAuth,
  ah(async (req, res) => {
    await revokeSessions(req.user._id);
    await audit(req, 'user.signed_out_everywhere', 'User', req.user._id);
    clearSession(res);
    res.json({ ok: true });
  })
);

export default router;
