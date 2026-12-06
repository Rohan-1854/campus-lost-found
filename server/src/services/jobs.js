import { Appointment, Claim, Handover } from '../models/index.js';
import { encryptJson } from '../utils/crypto.js';
import { refreshAllMatches, enqueue } from './matching.js';
import { deleteImage } from './images.js';
import { releaseItemIfFree } from './claims.js';
import { markUnclaimed } from './ageing.js';
import { onClipReady } from './vision.js';
import { notify, publishChange } from './live.js';
import { reportError } from './alerts.js';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

/** Visits that ended over 2 hours ago without anyone turning up become no-shows. */
export async function markNoShows(now = new Date()) {
  const stale = await Appointment.find({ status: 'booked', slotEnd: { $lt: new Date(now.getTime() - 2 * HOUR) } });
  for (const a of stale) {
    a.status = 'no_show';
    await a.save();
    const claim = await Claim.findOneAndUpdate({ _id: a.claim, status: 'scheduled' }, { $set: { status: 'no_show', decidedAt: now } });
    if (claim) {
      await releaseItemIfFree(claim.item);
      notify(claim.claimant, { kind: 'cancelled', title: 'You missed your visit', body: 'You can book a new visit from the item page.', link: `/board/${claim.item}` });
    }
  }
  if (stale.length) publishChange('claims', 'items');
  return stale.length;
}

/** Deletes the owner's live photo and personal details from handover logs past the retention period. */
export async function purgeHandovers(now = new Date()) {
  const due = await Handover.find({ purged: false, purgeAfter: { $lte: now } }).select('+livePhotoPath');
  for (const h of due) {
    await deleteImage(h.livePhotoPath);
    h.livePhotoPath = '';
    h.ownerSnapshot = encryptJson({ purged: true });
    h.purged = true;
    await h.save();
  }
  return due.length;
}

/**
 * Background jobs, run inside the API process (enough for one campus):
 *  - hourly: no-shows, retention purge, unclaimed items to the disposal queue
 *  - nightly at about 02:00 server time: re-score every open lost report
 */
export function startJobs() {
  const hourly = async () => {
    try {
      const n = await markNoShows();
      const p = await purgeHandovers();
      const u = await markUnclaimed();
      if (n || p || u) console.log(`[jobs] ${n} no-shows, ${p} handover records purged, ${u} items moved to disposal queue`);
    } catch (err) {
      reportError('hourly jobs', err);
    }
  };
  // When the AI image model finishes downloading, re-check every match with AI features.
  onClipReady(() => enqueue(refreshAllMatches));
  setInterval(hourly, HOUR).unref();
  setTimeout(hourly, 60 * 1000).unref();

  const now = new Date();
  const next = new Date(now);
  next.setHours(2, 0, 0, 0);
  if (next <= now) next.setTime(next.getTime() + DAY);
  setTimeout(function nightly() {
    enqueue(refreshAllMatches);
    setTimeout(nightly, DAY).unref();
  }, next - now).unref();
}
