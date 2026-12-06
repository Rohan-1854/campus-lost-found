import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { removeAllPush } from '../services/push.js';

export const AUTH_COOKIE = 'lf_session';
const SESSION_DAYS = 7;

export function issueSession(res, user) {
  const token = jwt.sign({ sub: String(user._id), v: user.sessionVersion ?? 0 }, env.jwtSecret, {
    algorithm: 'HS256',
    expiresIn: `${SESSION_DAYS}d`,
  });
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.isProd,
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSession(res) {
  res.clearCookie(AUTH_COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure: env.isProd });
}

/** Ends every session this person has, on every device. */
export async function revokeSessions(userId) {
  await User.updateOne({ _id: userId }, { $inc: { sessionVersion: 1 } });
  // A lost phone or a disabled account must stop getting alerts too.
  await removeAllPush(userId);
}

/** Loads req.user if a valid session cookie is present; never rejects. */
export async function loadUser(req, _res, next) {
  const token = req.cookies?.[AUTH_COOKIE];
  if (!token) return next();
  try {
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    const user = await User.findById(payload.sub);
    // A session stops working once the account is disabled or signed out everywhere.
    if (user && user.isActive && (payload.v ?? 0) === (user.sessionVersion ?? 0)) req.user = user;
  } catch {
    // invalid or expired token: treat as signed out
  }
  return next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
  return next();
}

/** requireRole('security', 'admin') */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Sign in to continue.' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Your account does not have access to this.' });
    }
    return next();
  };
}
