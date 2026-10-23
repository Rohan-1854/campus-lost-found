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
import { changeFeed } from './services/live.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cors({ origin: env.webOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));
  app.use(loadUser);
  app.use(changeFeed);

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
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
  app.use('/api', liveRoutes);
  app.use('/media', mediaRoutes);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use(errorHandler);
  return app;
}
