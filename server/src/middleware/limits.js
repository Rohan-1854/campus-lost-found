import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env.js';

/**
 * Rate limits. Campus Wi-Fi puts many students behind one network address, so limits per
 * address are generous; limits per signed-in person or per email are the tight ones.
 * The automated tests turn them off unless a test asks for them.
 */
const skipInTests = () => env.isTest && process.env.TEST_RATE_LIMITS !== '1';

/** 10.x, 172.16-31.x, 192.168.x, loopback, IPv6 private/link-local. */
export function isPrivateIp(ip = '') {
  const v = ip.replace(/^::ffff:/, '');
  return (
    /^(10\.|127\.|192\.168\.|169\.254\.)/.test(v) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(v) ||
    v === '::1' ||
    /^f[cd][0-9a-f]{2}:/i.test(v) ||
    /^fe80:/i.test(v)
  );
}

/**
 * On a cloud host, if the visitor's address can't be worked out (it shows as one of the host's
 * internal addresses), every visitor would share one limit and a busy campus would lock itself
 * out. Those address-based limits step aside then; the per-person and per-email limits still apply.
 */
const skipIpLimit = (req) => skipInTests() || (env.isProd && isPrivateIp(req.ip));

function make({ minutes, limit, message, key, perIp = false }) {
  return rateLimit({
    windowMs: minutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: perIp ? skipIpLimit : skipInTests,
    message: { error: message },
    ...(key ? { keyGenerator: key } : {}),
  });
}

const byIp = (req) => ipKeyGenerator(req.ip ?? '');
const byUser = (req) => (req.user ? `u:${req.user._id}` : byIp(req));
const byEmail = (req) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 200) : '';
  return email ? `e:${email}` : byIp(req);
};

/** Everything under /api, per network address: stops floods without bothering real use. */
export const apiLimiter = make({ minutes: 5, limit: 1500, message: 'Too many requests from this network. Wait a few minutes.', key: byIp, perIp: true });

/** Sign-in codes per network address (shared campus Wi-Fi) ... */
export const otpIpLimiter = make({ minutes: 15, limit: 300, message: 'Too many code requests. Wait 15 minutes and try again.', key: byIp, perIp: true });
// A demo site (codes shown on screen, shared demo accounts) needs room for many visitors per account.
const demo = env.exposeDevOtp && !env.isTest;

/** ... and per email address: at most 5 codes an hour, so nobody's inbox can be flooded. */
export const otpSendEmailLimiter = make({ minutes: 60, limit: demo ? 100 : 5, message: 'Too many codes asked for this email. Wait an hour and try again.', key: byEmail });
/** Code checks per email across all codes: 15 tries an hour caps guessing at about 1 in 66,000 per hour. */
export const otpVerifyEmailLimiter = make({ minutes: 60, limit: demo ? 200 : 15, message: 'Too many attempts for this email. Wait an hour and try again.', key: byEmail });

/** Reports, claims and lost reports per signed-in person. */
export const reportLimiter = make({ minutes: 60, limit: 10, message: 'You have filed a lot of reports in the last hour. Wait a while, or hand the items in at a security office.', key: byUser });
export const claimLimiter = make({ minutes: 60, limit: 10, message: 'Too many visit bookings in the last hour. Wait a while and try again.', key: byUser });
export const lostLimiter = make({ minutes: 60, limit: 10, message: 'Too many lost reports in the last hour. Wait a while and try again.', key: byUser });

/** Public look-ups (tag stickers, photo search) per network address. */
export const tagLookupLimiter = make({ minutes: 10, limit: 120, message: 'Too many sticker look-ups. Wait a few minutes.', key: byIp, perIp: true });
export const photoSearchLimiter = make({ minutes: 10, limit: 30, message: 'Too many photo searches. Wait a few minutes and try again.', key: byIp, perIp: true });

/** Desk: handover codes per officer. */
export const handoverCodeLimiter = make({ minutes: 10, limit: 10, message: 'Too many codes sent. Wait a few minutes.', key: byUser });

/** Crash reports sent by visitors' browsers, per network address. */
export const clientErrorLimiter = make({ minutes: 10, limit: 20, message: 'Too many reports.', key: byIp, perIp: true });
