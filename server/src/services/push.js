/**
 * Phone and desktop push alerts (Web Push). When someone turns on alerts, their browser gives us a
 * private address to send to; every in-app notification is then also pushed there, so it shows up
 * on the phone's lock screen even when the site is closed.
 *
 * The signing keys (VAPID) are made automatically on first start and kept in the database,
 * with the private half encrypted by ENCRYPTION_KEY. Nothing to set up. Optional:
 *   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY  use your own keys instead
 *   VAPID_SUBJECT                         contact for the push services (defaults to ADMIN_EMAIL)
 */
import mongoose from 'mongoose';
import * as webpush from 'web-push';
import { decryptJson, encryptJson } from '../utils/crypto.js';

const ObjectId = mongoose.Schema.Types.ObjectId;

const subscriptionSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
    lastOkAt: { type: Date, default: null },
  },
  { timestamps: true }
);
export const PushSubscription = mongoose.models.PushSubscription ?? mongoose.model('PushSubscription', subscriptionSchema);

const PushKeys =
  mongoose.models.PushKeys ?? mongoose.model('PushKeys', new mongoose.Schema({ _id: String, publicKey: String, sealedPrivate: { iv: String, tag: String, data: String } }));

let keys = null;

/** Loads (or creates once) the signing keys. */
export async function pushKeys() {
  if (keys) return keys;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    keys = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  } else {
    let doc = await PushKeys.findById('vapid');
    if (!doc) {
      const k = webpush.generateVAPIDKeys();
      try {
        doc = await PushKeys.create({ _id: 'vapid', publicKey: k.publicKey, sealedPrivate: encryptJson(k.privateKey) });
      } catch (err) {
        if (err?.code !== 11000) throw err;
        doc = await PushKeys.findById('vapid'); // another server instance made them first
      }
    }
    keys = { publicKey: doc.publicKey, privateKey: decryptJson(doc.sealedPrivate) };
  }
  const contact = (process.env.VAPID_SUBJECT || process.env.ADMIN_EMAIL || 'no-reply@example.edu').trim();
  webpush.setVapidDetails(contact.includes(':') ? contact : `mailto:${contact}`, keys.publicKey, keys.privateKey);
  return keys;
}

/** For tests. */
export function forgetPushKeys() {
  keys = null;
}

/** Push services only accept https addresses from the big browser vendors. */
const ALLOWED_PUSH_HOSTS = [
  /\.googleapis\.com$/, // Chrome, Edge on Android, Samsung Internet
  /\.mozilla\.com$/, // Firefox
  /\.mozaws\.net$/,
  /\.push\.apple\.com$/, // Safari, iPhone home-screen apps
  /\.notify\.windows\.com$/, // Edge on Windows
];

export function isAllowedEndpoint(endpoint) {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && ALLOWED_PUSH_HOSTS.some((re) => re.test(u.hostname));
  } catch {
    return false;
  }
}

// Tests swap this for a fake so nothing is sent over the network.
let sender = (sub, payload, options) => webpush.sendNotification(sub, payload, options);
export function setPushSender(fn) {
  sender = fn;
}

/**
 * Sends a notification to every phone and computer where this person turned alerts on.
 * Never throws. Addresses the push service says are gone (app uninstalled, alerts turned off)
 * are deleted.
 */
export async function pushToUser(userId, { title, body = '', link = '', kind = 'info' }) {
  let subs;
  try {
    subs = await PushSubscription.find({ user: userId });
    if (!subs.length) return 0;
    await pushKeys();
  } catch (err) {
    console.error('[push]', err.message);
    return 0;
  }
  // Only the wording of the notification goes out; the push service can't read it (it is encrypted).
  const payload = JSON.stringify({ title, body, link: link || '/dashboard', kind });
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sender({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, payload, { TTL: 24 * 3600, urgency: 'high' });
        sent += 1;
        await PushSubscription.updateOne({ _id: s._id }, { $set: { lastOkAt: new Date() } });
      } catch (err) {
        if (err?.statusCode === 404 || err?.statusCode === 410) await PushSubscription.deleteOne({ _id: s._id });
        else console.error('[push] could not send:', err?.statusCode ?? '', err?.message);
      }
    })
  );
  return sent;
}

/** Stops all alerts for a person (sign out everywhere, account disabled). */
export async function removeAllPush(userId) {
  await PushSubscription.deleteMany({ user: userId });
}
