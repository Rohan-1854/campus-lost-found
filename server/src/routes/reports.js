import { Router } from 'express';
import { Block, Category, Claim, DisposalRecord, Item, LostReport, MatchSuggestion, SecurityOffice } from '../models/index.js';
import { requireRole } from '../middleware/auth.js';
import { ah } from '../utils/http.js';
import { env } from '../config/env.js';

/**
 * Reporting & analytics for admins (spec section 10):
 * return rate, median time to return, loss hotspots by place and time, category mix,
 * unclaimed volume and disposal, and verification failure rate (a false-claim signal).
 */
const router = Router();
router.use(requireRole('admin'));

const DAY = 24 * 3600 * 1000;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function campusParts(date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: env.campusTz, weekday: 'short', hour: '2-digit', hourCycle: 'h23' })
      .formatToParts(date)
      .map((x) => [x.type, x.value])
  );
  return { weekday: WEEKDAYS.indexOf(p.weekday), hour: Number(p.hour) };
}

function median(values) {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function weekStart(date) {
  const d = new Date(date);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}

router.get(
  '/reports',
  ah(async (req, res) => {
    const days = [30, 90, 365].includes(Number(req.query.days)) ? Number(req.query.days) : 90;
    const since = new Date(Date.now() - days * DAY);

    const [items, blocks, categories, offices, claims, lost, matchedLost, disposals, storedNow] = await Promise.all([
      Item.find({ createdAt: { $gte: since }, status: { $ne: 'cancelled' } }).select('status category foundBlock foundAt returnedAt createdAt office'),
      Block.find().select('name'),
      Category.find().select('name'),
      SecurityOffice.find().select('name'),
      Claim.find({ createdAt: { $gte: since } }).select('status verification.passed'),
      LostReport.countDocuments({ createdAt: { $gte: since } }),
      MatchSuggestion.distinct('lostReport', { createdAt: { $gte: since } }),
      DisposalRecord.find({ at: { $gte: since } }).select('method'),
      Item.find({ status: { $in: ['in_custody', 'claim_in_progress', 'unclaimed'] } }).select('status office'),
    ]);

    const name = (list) => new Map(list.map((x) => [String(x._id), x.name]));
    const blockName = name(blocks);
    const categoryName = name(categories);
    const officeName = name(offices);

    // Headline numbers
    const reported = items.length;
    const returnedItems = items.filter((i) => i.status === 'returned' && i.returnedAt);
    const hoursToReturn = returnedItems.map((i) => (i.returnedAt - i.foundAt) / 3600000).filter((h) => h >= 0);
    const decided = claims.filter((c) => c.verification?.passed === true || c.verification?.passed === false);
    const failed = decided.filter((c) => c.verification.passed === false).length;

    // Hotspots: where and when things are found
    const byBlock = new Map();
    const byCategory = new Map();
    const grid = Array.from({ length: 7 }, () => new Array(24).fill(0));
    for (const i of items) {
      const b = String(i.foundBlock);
      byBlock.set(b, (byBlock.get(b) ?? 0) + 1);
      const c = String(i.category);
      byCategory.set(c, (byCategory.get(c) ?? 0) + 1);
      const { weekday, hour } = campusParts(i.foundAt);
      if (weekday >= 0) grid[weekday][hour] += 1;
    }
    const ranked = (m, names) =>
      [...m.entries()]
        .map(([id, count]) => ({ name: names.get(id) ?? 'Unknown', count }))
        .sort((a, b) => b.count - a.count);

    // Weekly trend: reported vs returned
    const weeks = new Map();
    const firstWeek = weekStart(since);
    for (let t = new Date(firstWeek).getTime(); t <= Date.now(); t += 7 * DAY) weeks.set(new Date(t).toISOString().slice(0, 10), { reported: 0, returned: 0 });
    for (const i of items) {
      const w = weeks.get(weekStart(i.createdAt));
      if (w) w.reported += 1;
      if (i.returnedAt) {
        const r = weeks.get(weekStart(i.returnedAt));
        if (r) r.returned += 1;
      }
    }

    // Inventory by office right now
    const inventory = new Map();
    for (const i of storedNow) {
      const key = String(i.office);
      const row = inventory.get(key) ?? { office: officeName.get(key) ?? 'Unknown', inStorage: 0, beingClaimed: 0, unclaimed: 0 };
      if (i.status === 'in_custody') row.inStorage += 1;
      if (i.status === 'claim_in_progress') row.beingClaimed += 1;
      if (i.status === 'unclaimed') row.unclaimed += 1;
      inventory.set(key, row);
    }

    const outcomes = { returned: 0, inStorage: 0, beingClaimed: 0, awaitingDropoff: 0, unclaimed: 0, disposed: 0 };
    for (const i of items) {
      if (i.status === 'returned') outcomes.returned += 1;
      else if (i.status === 'in_custody') outcomes.inStorage += 1;
      else if (i.status === 'claim_in_progress') outcomes.beingClaimed += 1;
      else if (i.status === 'awaiting_dropoff') outcomes.awaitingDropoff += 1;
      else if (i.status === 'unclaimed') outcomes.unclaimed += 1;
      else if (i.status === 'disposed') outcomes.disposed += 1;
    }

    res.json({
      days,
      since,
      headline: {
        reported,
        returned: returnedItems.length,
        returnRate: reported ? returnedItems.length / reported : null,
        medianHoursToReturn: median(hoursToReturn),
        lostReports: lost,
        lostReportsMatched: matchedLost.length,
        verifications: decided.length,
        verificationFailures: failed,
        verificationFailureRate: decided.length ? failed / decided.length : null,
        noShows: claims.filter((c) => c.status === 'no_show').length,
        disposed: disposals.length,
      },
      outcomes,
      hotspots: ranked(byBlock, blockName).slice(0, 10),
      categories: ranked(byCategory, categoryName),
      heatmap: { weekdays: WEEKDAYS, grid },
      trend: [...weeks.entries()].map(([week, v]) => ({ week, ...v })),
      inventory: [...inventory.values()].sort((a, b) => b.inStorage + b.unclaimed - (a.inStorage + a.unclaimed)),
      disposalMethods: disposals.reduce((acc, d) => ({ ...acc, [d.method]: (acc[d.method] ?? 0) + 1 }), {}),
    });
  })
);

/** Work queues across all offices, for the admin overview. */
router.get(
  '/queues',
  ah(async (_req, res) => {
    const now = new Date();
    const [scheduled, verified, awaiting, overdue, unclaimed, matches] = await Promise.all([
      Claim.countDocuments({ status: 'scheduled' }),
      Claim.countDocuments({ status: 'verified' }),
      Item.countDocuments({ status: 'awaiting_dropoff' }),
      Item.countDocuments({ status: 'awaiting_dropoff', dropOffDeadline: { $lt: now } }),
      Item.countDocuments({ status: 'unclaimed' }),
      MatchSuggestion.countDocuments({ status: 'suggested' }),
    ]);
    res.json({ visitsBooked: scheduled, verifiedAwaitingHandover: verified, awaitingDropoff: awaiting, overdueDropoff: overdue, disposalQueue: unclaimed, openMatches: matches });
  })
);

export default router;
