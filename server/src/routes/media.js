import { Router } from 'express';
import path from 'node:path';
import { UPLOAD_ROOT, photoStorage, readImage } from '../services/images.js';
import { LostReport } from '../models/index.js';
import { ah } from '../utils/http.js';

/**
 * Serves stored photos.
 *   /media/public/...   anyone (item photos shown on the board)
 *   /media/private/...  security officers and admins (location photos, handover photos),
 *                       and the owner of a lost report for that report's own photos
 */
const router = Router();

async function send(res, rel) {
  // path.normalize + prefix check stops "../" escapes
  const abs = path.normalize(path.join(UPLOAD_ROOT, rel));
  if (!abs.startsWith(UPLOAD_ROOT + path.sep)) return res.status(400).end();
  if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (photoStorage === 'db') {
    const key = path.relative(UPLOAD_ROOT, abs).split(path.sep).join('/');
    const data = await readImage(key).catch(() => null);
    if (!data) return res.status(404).json({ error: 'Photo not found.' });
    return res.type('image/jpeg').send(data);
  }
  return res.sendFile(abs, (err) => {
    if (err && !res.headersSent) res.status(404).json({ error: 'Photo not found.' });
  });
}

router.get('/public/*rest', (req, res) => send(res, path.join('public', ...[].concat(req.params.rest))));

router.get(
  '/private/*rest',
  ah(async (req, res) => {
    if (!req.user) return res.status(403).json({ error: 'Only security staff can view this photo.' });
    const rel = path.posix.join('private', ...[].concat(req.params.rest));
    if (!['security', 'admin'].includes(req.user.role)) {
      // Owners may see the photos they added to their own lost report, nothing else.
      const own = rel.startsWith('private/lost/') && (await LostReport.exists({ owner: req.user._id, 'photos.path': rel }));
      if (!own) return res.status(403).json({ error: 'Only security staff can view this photo.' });
    }
    res.setHeader('Cache-Control', 'private, no-store');
    return send(res, rel);
  })
);

export default router;
