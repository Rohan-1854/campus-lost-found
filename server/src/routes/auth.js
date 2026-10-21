import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../config/env.js';
import { Otp, User } from '../models/index.js';
import { randomOtp } from '../utils/crypto.js';
import { ah, HttpError } from '../utils/http.js';
import { sendMail } from '../services/mail.js';
import { audit } from '../services/audit.js';
import { issueSession, clearSession, requireAuth } from '../middleware/auth.js';

const router = Router();

const OTP_TTL_MIN = 10;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_SECONDS = 45;

// Per network address. Campus Wi-Fi puts many students behind one address, so this is generous;
// each email is separately protected by the resend wait and the wrong-attempt lock below.
const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many code requests. Wait 15 minutes and try again.' },
});

const emailSchema = z.object({ email: z.string().trim().toLowerCase().email() });

function domainAllowed(email) {
  if (env.allowedEmailDomains.length === 0) return true;
  const domain = email.split('@')[1];
  return env.allowedEmailDomains.includes(domain);
}

router.post(
  '/request-otp',
  otpLimiter,
  ah(async (req, res) => {
    const { email } = emailSchema.parse(req.body);
    if (!domainAllowed(email)) {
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

    await sendMail({
      to: email,
      subject: `Your Campus Lost & Found sign-in code: ${code}`,
      text: `Your sign-in code is ${code}. It expires in ${OTP_TTL_MIN} minutes.\nIf you did not request this, ignore this email.`,
    });

    res.json({
      message: `We sent a 6-digit code to ${email}.`,
      ...(env.exposeDevOtp ? { devOtp: code } : {}),
    });
  })
);

const verifySchema = emailSchema.extend({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });

router.post(
  '/verify-otp',
  otpLimiter,
  ah(async (req, res) => {
    const { email, code } = verifySchema.parse(req.body);
    const otp = await Otp.findOne({ email, purpose: 'login', usedAt: null }).sort({ createdAt: -1 });

    if (!otp || otp.expiresAt < new Date()) {
      throw new HttpError(400, 'This code has expired. Ask for a new one.');
    }
    if (otp.attempts >= OTP_MAX_ATTEMPTS) {
      throw new HttpError(429, 'Too many wrong attempts. Ask for a new code.');
    }
    const ok = await bcrypt.compare(code, otp.codeHash);
    if (!ok) {
      otp.attempts += 1;
      await otp.save();
      const left = OTP_MAX_ATTEMPTS - otp.attempts;
      throw new HttpError(400, `That code is wrong. ${left} attempt${left === 1 ? '' : 's'} left.`);
    }
    otp.usedAt = new Date();
    await otp.save();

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

export default router;
