import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { ah, HttpError } from '../utils/http.js';
import { PushSubscription, isAllowedEndpoint, pushKeys, pushToUser } from '../services/push.js';

const router = Router();

/** The public key browsers need to turn alerts on. Not secret. */
router.get(
  '/key',
  ah(async (_req, res) => {
    res.json({ publicKey: (await pushKeys()).publicKey });
  })
);

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

/** Turns alerts on for this browser. Each person can have up to 10 devices. */
router.post(
  '/subscribe',
  requireAuth,
  ah(async (req, res) => {
    const sub = subscriptionSchema.parse(req.body?.subscription ?? req.body);
    if (!isAllowedEndpoint(sub.endpoint)) throw new HttpError(400, 'This browser\'s push service is not supported.');
    await PushSubscription.findOneAndUpdate(
      { endpoint: sub.endpoint },
      { $set: { user: req.user._id, keys: sub.keys } },
      { upsert: true, setDefaultsOnInsert: true }
    );
    // Keep the 10 most recent devices.
    const extra = await PushSubscription.find({ user: req.user._id }).sort({ updatedAt: -1, _id: -1 }).skip(10).select('_id').lean();
    if (extra.length) await PushSubscription.deleteMany({ _id: { $in: extra.map((d) => d._id) } });
    res.json({ ok: true });
  })
);

/** Turns alerts off for this browser (also called when signing out). */
router.post(
  '/unsubscribe',
  ah(async (req, res) => {
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    if (endpoint) await PushSubscription.deleteOne({ endpoint });
    res.json({ ok: true });
  })
);

/** Sends a test alert to this person's devices. */
router.post(
  '/test',
  requireAuth,
  ah(async (req, res) => {
    const sent = await pushToUser(req.user._id, { title: 'Alerts are on', body: 'You will be told here when your item is found or a visit changes.', link: '/dashboard' });
    if (!sent) throw new HttpError(400, 'No device with alerts turned on. Turn them on first.');
    res.json({ sent });
  })
);

export default router;
