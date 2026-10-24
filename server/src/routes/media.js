import { Router } from 'express';
import path from 'node:path';
import { UPLOAD_ROOT, photoStorage, readImage } from '../services/images.js';

/**
 * Serves stored photos.
 *   /media/public/...   anyone (item photos shown on the board)
 *   /media/private/...  security officers and admins only (location photos, handover photos)
 */
const router = Router();

async function send(res, rel) {
  // path.normalize + prefix check stops "../" escapes
  const abs = path.normalize(path.join(UPLOAD_ROOT, rel));
  if (!abs.startsWith(UPLOAD_ROOT + path.sep)) return res.status(400).end();
  res.setHeader('Cache-Control', 'private, max-age=3600');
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

router.get('/private/*rest', (req, res) => {
  if (!req.user || !['security', 'admin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only security staff can view this photo.' });
  }
  return send(res, path.join('private', ...[].concat(req.params.rest)));
});

export default router;
