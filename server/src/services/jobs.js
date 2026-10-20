import { refreshAllMatches, enqueue } from './matching.js';

const DAY = 24 * 3600 * 1000;

/**
 * Background jobs. Runs inside the API process, which is enough for one campus.
 * The nightly match refresh runs at about 02:00 server time, then every 24 hours.
 */
export function startJobs() {
  const now = new Date();
  const next = new Date(now);
  next.setHours(2, 0, 0, 0);
  if (next <= now) next.setTime(next.getTime() + DAY);
  setTimeout(function nightly() {
    enqueue(refreshAllMatches);
    setTimeout(nightly, DAY);
  }, next - now).unref();
}
