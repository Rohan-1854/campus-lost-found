/**
 * Matching engine: scores how likely a found item is the one described in a lost report.
 *
 * Signals (each 0..1), combined as a weighted average over whichever are available:
 *   category   same type of item
 *   text       title / description / brand words in common (with synonyms and fuzzy matching)
 *   image      photo-to-photo similarity (CLIP, or built-in colour + shape), or
 *              description-to-photo similarity (CLIP only) when the owner has no photo
 *   colour     stated colour vs the found item's colour (typed or detected from its photo)
 *   location   same block, or distance between where it was lost and found
 *   time       found inside or soon after the time window it was lost in
 *
 * scoreMatch() is a pure function so it can be tested against fixtures without a database.
 */
import { Item, LostReport, MatchSuggestion, VisionFeature } from '../models/index.js';
import { readImage } from './images.js';
import { analyzePhoto, clipReady, photoSimilarity, textEmbedding, textPhotoSimilarity } from './vision.js';
import { sendMail } from './mail.js';
import { notify, publishChange } from './live.js';
import { reportError } from './alerts.js';

export const MATCH_THRESHOLD = 0.55;
const BOARD_STATUSES = ['in_custody', 'claim_in_progress'];

const WEIGHTS = { category: 0.2, text: 0.2, image: 0.25, colour: 0.1, location: 0.12, time: 0.13 };

// ---------- text ----------

const STOP = new Set(
  'a an the and or of with in on at for to my is it its this that from by near some small big large new old one two'.split(' ')
);
const SYNONYMS = {
  mobile: 'phone', cellphone: 'phone', smartphone: 'phone', iphone: 'phone', handset: 'phone',
  backpack: 'bag', rucksack: 'bag', schoolbag: 'bag', satchel: 'bag', handbag: 'bag',
  purse: 'wallet', billfold: 'wallet',
  earbuds: 'earphones', earpods: 'earphones', headphones: 'earphones', airpods: 'earphones', tws: 'earphones',
  flask: 'bottle', sipper: 'bottle', tumbler: 'bottle',
  specs: 'glasses', spectacles: 'glasses', sunglasses: 'glasses', shades: 'glasses',
  notebook: 'notes', copy: 'notes', register: 'notes', diary: 'notes',
  laptop: 'laptop', macbook: 'laptop', notebookpc: 'laptop',
  idcard: 'id', identity: 'id', icard: 'id',
  keychain: 'keys', keyring: 'keys', key: 'keys',
  jacket: 'jacket', hoodie: 'jacket', sweatshirt: 'jacket', coat: 'jacket',
  charger: 'charger', adapter: 'charger', cable: 'charger',
  watch: 'watch', smartwatch: 'watch', band: 'watch',
  umbrella: 'umbrella', brolly: 'umbrella',
  grey: 'gray', golden: 'gold', silvery: 'silver',
  // Hindi and Hinglish words students often type (multilingual descriptions, cf. Dhanawardhana et al. 2025)
  batua: 'wallet', batwa: 'wallet', chabi: 'keys', chaabi: 'keys', chabhi: 'keys',
  chashma: 'glasses', chasma: 'glasses', ainak: 'glasses', ghadi: 'watch', gharhi: 'watch',
  botal: 'bottle', jhola: 'bag', thaila: 'bag', basta: 'bag', kitab: 'notes', kitaab: 'notes',
  chhata: 'umbrella', chhatri: 'umbrella', chata: 'umbrella', chatri: 'umbrella',
  angoothi: 'ring', anguthi: 'ring', kangan: 'bracelet', jacketwa: 'jacket',
  kala: 'black', kaala: 'black', kali: 'black', safed: 'white', safaid: 'white', lal: 'red', laal: 'red',
  neela: 'blue', nila: 'blue', hara: 'green', hari: 'green', peela: 'yellow', pila: 'yellow',
  bhura: 'brown', gulabi: 'pink', sunehra: 'gold', chandi: 'silver', naya: 'new', purana: 'old',
};

function stem(w) {
  if (w.length > 4 && w.endsWith('es')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s')) return w.slice(0, -1);
  return w;
}

export function tokens(text) {
  return new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP.has(w))
      .map((w) => SYNONYMS[w] ?? SYNONYMS[stem(w)] ?? stem(w))
  );
}

function trigrams(text) {
  const s = ` ${String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const out = new Set();
  for (let i = 0; i < s.length - 2; i += 1) out.add(s.slice(i, i + 3));
  return out;
}

function dice(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let common = 0;
  for (const x of a) if (b.has(x)) common += 1;
  return (2 * common) / (a.size + b.size);
}

export function textSimilarity(a, b) {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return null;
  // Containment: how much of the shorter description appears in the longer one.
  let common = 0;
  for (const x of ta) if (tb.has(x)) common += 1;
  const containment = common / Math.min(ta.size, tb.size);
  return Math.min(1, Math.max(0.6 * containment + 0.4 * dice(ta, tb), 0.8 * dice(trigrams(a), trigrams(b))));
}

// ---------- colour ----------

const COLOUR_FAMILY = {
  black: 'black', charcoal: 'black', jet: 'black',
  white: 'white', cream: 'white', ivory: 'white', offwhite: 'white',
  grey: 'grey', gray: 'grey', silver: 'grey', ash: 'grey',
  red: 'red', maroon: 'red', crimson: 'red', burgundy: 'red', wine: 'red',
  orange: 'orange', rust: 'orange',
  yellow: 'yellow', mustard: 'yellow', gold: 'yellow', golden: 'yellow',
  green: 'green', olive: 'green', lime: 'green', teal: 'green', mint: 'green',
  blue: 'blue', navy: 'blue', sky: 'blue', royal: 'blue', cyan: 'blue', turquoise: 'blue',
  purple: 'purple', violet: 'purple', lavender: 'purple', lilac: 'purple',
  pink: 'pink', rose: 'pink', magenta: 'pink',
  brown: 'brown', tan: 'brown', beige: 'brown', khaki: 'brown', chocolate: 'brown', coffee: 'brown',
  // Hindi / Hinglish
  kala: 'black', kaala: 'black', kali: 'black', safed: 'white', safaid: 'white', chandi: 'grey',
  lal: 'red', laal: 'red', narangi: 'orange', peela: 'yellow', pila: 'yellow', sunehra: 'yellow',
  hara: 'green', hari: 'green', neela: 'blue', nila: 'blue', aasmani: 'blue', baingani: 'purple',
  gulabi: 'pink', bhura: 'brown',
};
const NEAR = new Set(['black|grey', 'grey|white', 'blue|purple', 'red|pink', 'red|orange', 'orange|yellow', 'brown|orange', 'brown|yellow', 'green|blue']);

export function colourFamilies(text) {
  const out = new Set();
  for (const w of String(text || '').toLowerCase().split(/[^a-z]+/)) if (COLOUR_FAMILY[w]) out.add(COLOUR_FAMILY[w]);
  return out;
}

export function colourSimilarity(a, b) {
  const fa = colourFamilies(a);
  const fb = colourFamilies(b);
  if (fa.size === 0 || fb.size === 0) return null;
  for (const x of fa) if (fb.has(x)) return 1;
  for (const x of fa) for (const y of fb) if (NEAR.has([x, y].sort().join('|'))) return 0.5;
  return 0;
}

// ---------- place and time ----------

function metres(p, q) {
  const R = 6371000;
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(q.lat - p.lat) / 2) ** 2 + Math.cos(rad(p.lat)) * Math.cos(rad(q.lat)) * Math.sin(rad(q.lng - p.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function locationSimilarity(lostBlock, foundBlock) {
  if (!lostBlock || !foundBlock) return null;
  if (String(lostBlock._id) === String(foundBlock._id)) return { score: 1, metres: 0 };
  if (!lostBlock.location || !foundBlock.location) return { score: 0.3, metres: null };
  const m = metres(lostBlock.location, foundBlock.location);
  return { score: Math.max(0, 0.85 * (1 - m / 1500)), metres: Math.round(m) };
}

const HOUR = 3600 * 1000;

export function timeSimilarity(lostFrom, lostTo, foundAt) {
  const from = new Date(lostFrom).getTime();
  const to = new Date(lostTo).getTime();
  const at = new Date(foundAt).getTime();
  if (at < from - 2 * HOUR) return { score: 0, impossible: true, hoursAfter: (at - to) / HOUR };
  if (at <= to + 2 * HOUR) return { score: 1, impossible: false, hoursAfter: 0 };
  const hours = (at - to) / HOUR;
  return { score: Math.max(0.15, 1 - hours / (24 * 7)), impossible: false, hoursAfter: hours };
}

// ---------- combined ----------

function lostText(r) {
  return [r.title, r.brand, r.color, r.description].filter(Boolean).join(' ');
}
function foundText(i) {
  return [i.title, i.brand, i.color, i.description].filter(Boolean).join(' ');
}

/**
 * @param lost   { title, description, color, brand, category, lostBlock, lostFrom, lostTo }
 * @param found  { title, description, color, brand, detectedColor, category, foundBlock, foundAt }
 * @param vision { lostPhotos: features[], foundPhotos: features[], lostTextClip: number[]|null }
 * @returns { score: 0..1, reasons: string[], parts }
 */
export function scoreMatch(lost, found, vision = {}) {
  const parts = {};
  const reasons = [];

  const sameCategory = String(lost.category?._id ?? lost.category) === String(found.category?._id ?? found.category);
  parts.category = sameCategory ? 1 : 0;
  if (sameCategory && found.category?.name) reasons.push(`Same type of item (${found.category.name})`);

  parts.text = textSimilarity(lostText(lost), foundText(found));
  if (parts.text != null && parts.text >= 0.5) reasons.push('Description is similar');

  // Image: photo vs photo first, then description vs photo.
  const lostPhotos = vision.lostPhotos ?? [];
  const foundPhotos = vision.foundPhotos ?? [];
  let best = null;
  for (const a of lostPhotos) {
    for (const b of foundPhotos) {
      const s = photoSimilarity(a, b);
      if (s && (!best || s.score > best.score)) best = s;
    }
  }
  if (!best && vision.lostTextClip) {
    for (const b of foundPhotos) {
      const s = textPhotoSimilarity(vision.lostTextClip, b);
      if (s != null && (!best || s > best.score)) best = { score: s, method: 'ai-text' };
    }
  }
  if (best) {
    parts.image = best.score;
    const pct = Math.round(best.score * 100);
    if (best.score >= 0.6) {
      reasons.push(
        best.method === 'ai'
          ? `Photos look alike (AI image match ${pct}%)`
          : best.method === 'ai-text'
            ? `The photo fits your description (AI ${pct}%)`
            : `Similar colours and shape in the photos (${pct}%)`
      );
    }
  }

  const foundColour = [found.color, found.detectedColor].filter(Boolean).join(' ');
  parts.colour = colourSimilarity(lost.color || lost.title, foundColour);
  if (parts.colour === 1) reasons.push(`Same colour (${[...colourFamilies(foundColour)][0]})`);

  const loc = locationSimilarity(lost.lostBlock, found.foundBlock);
  if (loc) {
    parts.location = loc.score;
    if (loc.score === 1) reasons.push(`Found where you lost it (${found.foundBlock?.name ?? 'same place'})`);
    else if (loc.metres != null && loc.metres <= 600) reasons.push(`Found nearby, about ${loc.metres} m away`);
  }

  const t = timeSimilarity(lost.lostFrom, lost.lostTo, found.foundAt);
  parts.time = t.score;
  if (!t.impossible) {
    if (t.hoursAfter === 0) reasons.push('Found during the time you lost it');
    else if (t.hoursAfter < 48) reasons.push(`Found ${Math.round(t.hoursAfter)} h after you lost it`);
  }

  let num = 0;
  let den = 0;
  for (const [k, w] of Object.entries(WEIGHTS)) {
    if (parts[k] == null) continue;
    num += w * parts[k];
    den += w;
  }
  let score = den ? num / den : 0;
  // People sometimes pick a different category, so it lowers the score instead of ruling it out,
  // and lowers it less when the photos and description clearly agree.
  if (!sameCategory) score *= (parts.image ?? 0) >= 0.8 && (parts.text ?? 0) >= 0.5 ? 0.85 : 0.6;
  if (t.impossible) score *= 0.25; // found before it was lost
  return { score: +score.toFixed(3), reasons, parts };
}

// ---------- features ----------

let queue = Promise.resolve();
/** Runs vision work one job at a time so a burst of reports doesn't overload the server. */
export function enqueue(fn) {
  const run = queue.then(fn).catch((err) => reportError('matching', err));
  queue = run;
  return run;
}

async function readUpload(rel) {
  const data = await readImage(rel);
  if (!data) throw new Error(`photo missing: ${rel}`);
  return data;
}

async function ensureFeatures(owner, photoPaths) {
  const key = owner.item ? { item: owner.item } : { lostReport: owner.lostReport };
  const existing = await VisionFeature.find(key).select('+clip');
  // Photos analysed while the AI model was still downloading get their AI features now.
  if (clipReady()) {
    for (const f of existing) {
      if (f.clip?.length) continue;
      const buf = await readUpload(f.path).catch(() => null);
      if (!buf) continue;
      const fresh = await analyzePhoto(buf);
      if (fresh.clip) {
        f.clip = fresh.clip;
        f.clipModel = fresh.clipModel;
        await f.save();
      }
    }
  }
  const have = new Set(existing.map((f) => f.path));
  const out = [...existing];
  for (const p of photoPaths) {
    if (have.has(p)) continue;
    const buf = await readUpload(p).catch(() => null);
    if (!buf) continue;
    const f = await analyzePhoto(buf);
    out.push(await VisionFeature.create({ ...key, path: p, ...f }));
  }
  return out;
}

export async function analyzeItem(itemId) {
  const item = await Item.findById(itemId);
  if (!item) return [];
  const paths = [...(item.officerPhotos || []), ...(item.finderPhotos || [])].map((p) => p.path);
  const features = await ensureFeatures({ item: item._id }, paths);
  if (!item.detectedColor) {
    const dom = features.find((f) => f.dominantColor)?.dominantColor;
    if (dom) await Item.updateOne({ _id: item._id }, { $set: { detectedColor: dom } });
  }
  return features;
}

export async function analyzeLostReport(reportId) {
  const report = await LostReport.findById(reportId).select('+textClip');
  if (!report) return { features: [], textClip: null };
  const features = await ensureFeatures({ lostReport: report._id }, (report.photos || []).map((p) => p.path));
  let textClip = report.textClip?.length ? report.textClip : null;
  if (!textClip) {
    textClip = await textEmbedding([report.color, report.brand, report.title, report.description].filter(Boolean).join(' ')).catch(() => null);
    if (textClip) await LostReport.updateOne({ _id: report._id }, { $set: { textClip, textClipModel: 'clip' } });
  }
  return { features, textClip };
}

// ---------- persistence ----------

const POP_ITEM = [
  { path: 'category', select: 'name slug' },
  { path: 'foundBlock', select: 'name code location' },
];
const POP_LOST = [
  { path: 'category', select: 'name slug' },
  { path: 'lostBlock', select: 'name code location' },
];

async function save(report, item, result) {
  const existing = await MatchSuggestion.findOne({ lostReport: report._id, item: item._id });
  if (result.score < MATCH_THRESHOLD) {
    if (existing?.status === 'suggested') await MatchSuggestion.deleteOne({ _id: existing._id });
    return null;
  }
  if (existing) {
    existing.score = result.score;
    existing.reasons = result.reasons;
    await existing.save();
    return null; // not new
  }
  return MatchSuggestion.create({ lostReport: report._id, item: item._id, score: result.score, reasons: result.reasons });
}

async function notifyOwner(report, item, created) {
  if (!created) return;
  await report.populate('owner', 'email name');
  notify(report.owner?._id, { kind: 'match', title: `Possible match for your lost ${report.title}`, body: `"${item.title}" (${item.refCode}) may be yours.`, link: `/lost/${report._id}` });
  publishChange('lost');
  if (!report.owner?.email) return;
  await sendMail({
    to: report.owner.email,
    subject: `Possible match for your lost ${report.title}`,
    text: `A found item may be yours: "${item.title}" (${item.refCode}).\nOpen Campus Lost & Found to see it and book a visit to the security office.`,
  }).catch((e) => console.error('[mail]', e.message));
}

/** Score one lost report against every item currently on the board. */
export async function matchLostReport(reportId, { notify = true } = {}) {
  const report = await LostReport.findById(reportId).populate(POP_LOST);
  if (!report || !['open', 'matched'].includes(report.status)) return [];
  const { features: lostPhotos, textClip } = await analyzeLostReport(report._id);

  const items = await Item.find({
    status: { $in: BOARD_STATUSES },
    foundAt: { $gte: new Date(new Date(report.lostFrom).getTime() - 24 * HOUR) },
  })
    .populate(POP_ITEM)
    .limit(1000);

  const created = [];
  for (const item of items) {
    const foundPhotos = await analyzeItem(item._id); // computes any missing photo features
    const result = scoreMatch(report, item, { lostPhotos, foundPhotos, lostTextClip: textClip });
    const c = await save(report, item, result);
    if (c) {
      created.push(c);
      if (notify) await notifyOwner(report, item, c);
    }
  }
  const total = await MatchSuggestion.countDocuments({ lostReport: report._id, status: 'suggested' });
  await LostReport.updateOne(
    { _id: report._id, status: { $in: ['open', 'matched'] } },
    { $set: { lastMatchedAt: new Date(), status: total > 0 ? 'matched' : 'open' } }
  );
  return created;
}

/** Score one found item against every open lost report (when it goes on the board). */
export async function matchItem(itemId, { notify = true } = {}) {
  await analyzeItem(itemId);
  const item = await Item.findById(itemId).populate(POP_ITEM);
  if (!item || !BOARD_STATUSES.includes(item.status)) return [];
  const foundPhotos = await VisionFeature.find({ item: item._id }).select('+clip');
  const reports = await LostReport.find({
    status: { $in: ['open', 'matched'] },
    lostFrom: { $lte: new Date(new Date(item.foundAt).getTime() + 2 * HOUR) },
  })
    .select('+textClip')
    .populate(POP_LOST)
    .limit(2000);

  const created = [];
  for (const report of reports) {
    const lostPhotos = await VisionFeature.find({ lostReport: report._id }).select('+clip');
    const result = scoreMatch(report, item, { lostPhotos, foundPhotos, lostTextClip: report.textClip?.length ? report.textClip : null });
    const c = await save(report, item, result);
    if (c) {
      created.push(c);
      await LostReport.updateOne({ _id: report._id, status: 'open' }, { $set: { status: 'matched' } });
      if (notify) await notifyOwner(report, item, c);
    }
  }
  return created;
}

/** Nightly: re-score every open lost report (picks up model upgrades and edited details). */
export async function refreshAllMatches() {
  const reports = await LostReport.find({ status: { $in: ['open', 'matched'] } }).select('_id');
  let created = 0;
  for (const r of reports) created += (await matchLostReport(r._id, { notify: true })).length;
  console.log(`[matching] nightly refresh: ${reports.length} lost reports, ${created} new suggestions`);
  return { reports: reports.length, created };
}
