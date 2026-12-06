import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { loadUser } from './middleware/auth.js';
import { errorHandler } from './utils/http.js';
import authRoutes from './routes/auth.js';
import campusRoutes from './routes/campus.js';
import adminRoutes from './routes/admin.js';
import itemRoutes from './routes/items.js';
import mediaRoutes from './routes/media.js';
import deskRoutes from './routes/desk.js';
import boardRoutes from './routes/board.js';
import lostRoutes from './routes/lost.js';
import claimRoutes from './routes/claims.js';
import visitRoutes from './routes/visits.js';
import disposalRoutes from './routes/disposal.js';
import adminCampusRoutes from './routes/adminCampus.js';
import reportRoutes from './routes/reports.js';
import liveRoutes from './routes/live.js';
import tagRoutes from './routes/tags.js';
import pushRoutes from './routes/push.js';
import { changeFeed } from './services/live.js';
import { apiLimiter, clientErrorLimiter } from './middleware/limits.js';
import mongoose from 'mongoose';
import { reportError } from './services/alerts.js';

/**
 * Blocks cross-site requests that change data (CSRF), on top of the SameSite cookie.
 * Browsers mark every request with where it came from; a page on another site can't fake that.
 */
export function sameSiteOnly(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const site = req.get('sec-fetch-site');
  if (site === 'cross-site') return res.status(403).json({ error: 'Requests from other websites are not allowed.' });
  const origin = req.get('origin');
  if (origin && !site) {
    // Older browsers: compare the Origin header with the address the request was sent to.
    let host = '';
    try {
      host = new URL(origin).host;
    } catch {
      return res.status(403).json({ error: 'Requests from other websites are not allowed.' });
    }
    const target = req.get('x-forwarded-host') || req.get('host');
    const allowed = [target, ...env.webOrigin.split(',').map((o) => o.trim()).filter(Boolean).map((o) => { try { return new URL(o).host; } catch { return ''; } })];
    if (!allowed.includes(host)) return res.status(403).json({ error: 'Requests from other websites are not allowed.' });
  }
  return next();
}

export function createApp() {
  const app = express();
  app.set('trust proxy', env.trustProxy);
  app.disable('x-powered-by');

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cors({ origin: env.webOrigin.split(',').map((o) => o.trim()), credentials: true }));
  app.use('/api', apiLimiter);
  app.use(sameSiteOnly);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
  app.use(loadUser);
  app.use(changeFeed);

  // Used by Render and the uptime check: "ok" only when the database answers too.
  app.get('/api/health', async (_req, res) => {
    try {
      if (mongoose.connection.readyState !== 1) throw new Error('not connected');
      await mongoose.connection.db.admin().ping();
      res.json({ ok: true, db: 'ok' });
    } catch {
      res.status(503).json({ ok: false, db: 'down' });
    }
  });
  // The website reports pages that crashed in a visitor's browser (message only, no personal data).
  app.post('/api/client-error', clientErrorLimiter, express.json({ limit: '8kb' }), (req, res) => {
    const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
    const err = new Error(clip(req.body?.message, 300) || 'Unknown page error');
    err.stack = [err.message, clip(req.body?.stack, 1500)].join('\n');
    reportError("website (visitor's browser)", err, { Page: clip(req.body?.path, 200).split('?')[0], Code: clip(req.body?.digest, 40) });
    res.status(204).end();
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/campus', campusRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/admin', adminCampusRoutes);
  app.use('/api/admin', reportRoutes);
  app.use('/api/items', itemRoutes);
  app.use('/api/desk', deskRoutes);
  app.use('/api/desk', visitRoutes);
  app.use('/api/desk', disposalRoutes);
  app.use('/api/claims', claimRoutes);
  app.use('/api/board', boardRoutes);
  app.use('/api/lost', lostRoutes);
  app.use('/api/tags', tagRoutes);
  app.use('/api/push', pushRoutes);
  app.use('/api', liveRoutes);
  app.use('/media', mediaRoutes);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use(errorHandler);
  return app;
}
