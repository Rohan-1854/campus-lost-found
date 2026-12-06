import { ZodError } from 'zod';
import { reportError } from '../services/alerts.js';

/** Wraps an async route handler so thrown errors reach the error middleware. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const field = first?.path?.join('.') || 'input';
    return res.status(400).json({ error: `${field}: ${first?.message}`, issues: err.issues });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err?.name === 'MulterError') {
    const messages = {
      LIMIT_FILE_SIZE: 'Each photo must be under 10 MB.',
      LIMIT_FILE_COUNT: 'Too many photos. Add up to 3 item photos and 1 location photo.',
      LIMIT_UNEXPECTED_FILE: 'Too many photos. Add up to 3 item photos and 1 location photo.',
    };
    return res.status(400).json({ error: messages[err.code] ?? 'The photo upload failed. Try again.' });
  }
  if (err?.name === 'CastError') return res.status(400).json({ error: 'Invalid id.' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request was not valid JSON.' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large.' });
  if (err?.code === 11000) return res.status(409).json({ error: 'This record already exists.' });
  reportError('api', err, { Request: `${req.method} ${String(req.originalUrl ?? '').split('?')[0]}` });
  return res.status(500).json({ error: 'Something went wrong on the server. Try again.' });
}
