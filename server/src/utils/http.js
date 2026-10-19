import { ZodError } from 'zod';

/** Wraps an async route handler so thrown errors reach the error middleware. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const field = first?.path?.join('.') || 'input';
    return res.status(400).json({ error: `${field}: ${first?.message}`, issues: err.issues });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err?.name === 'CastError') return res.status(400).json({ error: 'Invalid id.' });
  if (err?.code === 11000) return res.status(409).json({ error: 'This record already exists.' });
  console.error(err);
  return res.status(500).json({ error: 'Something went wrong on the server. Try again.' });
}
