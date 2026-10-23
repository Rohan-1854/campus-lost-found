import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth } from '../middleware/auth.js';
import { Notification } from '../models/index.js';
import { ah, HttpError } from '../utils/http.js';
import { notificationView, subscribe } from '../services/live.js';

const router = Router();

/** Server-Sent Events stream for live updates. One per open browser tab. */
router.get('/events', requireAuth, (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  const me = String(req.user._id);
  const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  send('hello', { at: Date.now() });

  const off = subscribe((e) => {
    if (e.kind === 'notification') {
      if (e.user === me) send('notification', e.notification);
    } else if (e.kind === 'changed') {
      send('changed', { areas: e.areas, at: e.at });
    }
  });
  // Comments keep proxies and laptops on sleep-prone Wi-Fi from closing the stream.
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    clearInterval(ping);
    off();
  });
});

router.get(
  '/notifications',
  requireAuth,
  ah(async (req, res) => {
    const [items, unread] = await Promise.all([
      Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(30),
      Notification.countDocuments({ user: req.user._id, readAt: null }),
    ]);
    res.json({ notifications: items.map(notificationView), unread });
  })
);

router.post(
  '/notifications/read-all',
  requireAuth,
  ah(async (req, res) => {
    await Notification.updateMany({ user: req.user._id, readAt: null }, { $set: { readAt: new Date() } });
    res.json({ ok: true });
  })
);

router.post(
  '/notifications/:id/read',
  requireAuth,
  ah(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Not found.');
    await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { $set: { readAt: new Date() } });
    res.json({ ok: true });
  })
);

export default router;
