/**
 * Live sync between everyone's screens.
 *
 * Two kinds of message go out over one Server-Sent Events stream per signed-in browser:
 *  - "changed": a light ping that something in an area changed (items, claims, lost reports,
 *    campus setup). It carries no personal data; open pages simply reload their own data,
 *    which the API filters by role as usual. This keeps the finder, the security desk, the
 *    owner and the admin looking at the same state without refreshing.
 *  - "notification": a personal message for one user, also stored for the bell menu.
 */
import { EventEmitter } from 'node:events';
import { Notification, User } from '../models/index.js';
import { pushToUser } from './push.js';

const bus = new EventEmitter();
bus.setMaxListeners(0);

export function subscribe(fn) {
  bus.on('event', fn);
  return () => bus.off('event', fn);
}

let pending = new Set();
let timer = null;

/** Tell open pages that data in these areas changed. Bursts are merged into one ping. */
export function publishChange(...areas) {
  for (const a of areas) pending.add(a);
  if (timer) return;
  timer = setTimeout(() => {
    const list = [...pending];
    pending = new Set();
    timer = null;
    bus.emit('event', { kind: 'changed', areas: list, at: Date.now() });
  }, 150);
}

export function notificationView(n) {
  return { _id: n._id, kind: n.kind, title: n.title, body: n.body, link: n.link, readAt: n.readAt, createdAt: n.createdAt };
}

/** Stores a notification for each user and pushes it to their open browsers. Never throws. */
export async function notify(userIds, { kind = 'info', title, body = '', link = '' }) {
  const ids = [...new Set([].concat(userIds).filter(Boolean).map(String))];
  for (const id of ids) {
    try {
      const n = await Notification.create({ user: id, kind, title, body, link });
      bus.emit('event', { kind: 'notification', user: id, notification: notificationView(n) });
      // Also to their phone's lock screen, if they turned alerts on (in the background).
      pushToUser(id, { kind, title, body, link });
    } catch (err) {
      console.error('[notify]', err.message);
    }
  }
}

/** Notifies every active security officer at one office. */
export async function notifyOffice(officeId, message) {
  if (!officeId) return;
  const officers = await User.find({ role: 'security', office: officeId, isActive: true }).distinct('_id');
  await notify(officers, message);
}

/** Express middleware: after any successful change through the API, ping open pages. */
export function changeFeed(req, res, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    const p = req.originalUrl;
    if (p.startsWith('/api/auth') || p.startsWith('/api/notifications') || p.startsWith('/api/board/photo-search')) return;
    const areas = [];
    if (/^\/api\/(items|desk|board|tags)/.test(p)) areas.push('items');
    if (/^\/api\/(claims|desk)/.test(p)) areas.push('claims');
    if (/^\/api\/lost/.test(p)) areas.push('lost');
    if (/^\/api\/admin/.test(p)) areas.push('campus');
    if (areas.length) publishChange(...areas);
  });
  next();
}
