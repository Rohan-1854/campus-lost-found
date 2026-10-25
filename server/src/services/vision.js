/**
 * Computer vision for matching lost and found items.
 *
 * Two layers:
 *  1. CLIP (openai/clip-vit-base-patch32, ONNX build) running locally through transformers.js.
 *     Turns a photo, or a written description, into a 512-number "visual meaning" vector.
 *     Two photos of the same backpack land close together even from different angles,
 *     and the text "black backpack with guitar keychain" lands close to a photo of it.
 *     The model (~150 MB) downloads once from Hugging Face on first use and is cached.
 *  2. Built-in features with sharp (always available, no download):
 *     a colour histogram, the dominant colour name, and a 64-bit difference hash (shape fingerprint).
 *
 * If CLIP can't load (offline, VISION_CLIP=off), matching keeps working on layer 2.
 */
import sharp from 'sharp';
// Refuse images that would expand to more than 50 megapixels in memory (decompression bombs).
const SAFE = { limitInputPixels: 50_000_000 };
import { env } from '../config/env.js';

const CLIP_MODEL = process.env.VISION_CLIP_MODEL || 'Xenova/clip-vit-base-patch32';
const CLIP_ENABLED = (process.env.VISION_CLIP || 'on') !== 'off';

let clipState = { status: CLIP_ENABLED ? 'idle' : 'disabled', error: null };
let clipLoading = null;
let clip = null; // { processor, visionModel, tokenizer, textModel, RawImage }
const readyListeners = [];

/** Runs fn once the AI model has loaded (used to re-check matches with AI features). */
export function onClipReady(fn) {
  if (clip) fn();
  else readyListeners.push(fn);
}

export function visionStatus() {
  return { clip: clipState.status, model: CLIP_MODEL, error: clipState.error };
}

async function loadClip() {
  if (!CLIP_ENABLED) return null;
  if (clip) return clip;
  if (clipState.status === 'failed') return null;
  if (!clipLoading) {
    clipState = { status: 'loading', error: null };
    clipLoading = (async () => {
      try {
        const tf = await import('@huggingface/transformers');
        if (process.env.VISION_CACHE_DIR) tf.env.cacheDir = process.env.VISION_CACHE_DIR;
        const [processor, visionModel, tokenizer, textModel] = await Promise.all([
          tf.AutoProcessor.from_pretrained(CLIP_MODEL),
          tf.CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: 'q8' }),
          tf.AutoTokenizer.from_pretrained(CLIP_MODEL),
          tf.CLIPTextModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: 'q8' }),
        ]);
        clip = { processor, visionModel, tokenizer, textModel, RawImage: tf.RawImage };
        clipState = { status: 'ready', error: null };
        console.log(`[vision] CLIP ready (${CLIP_MODEL})`);
        for (const fn of readyListeners.splice(0)) setTimeout(fn, 0);
        return clip;
      } catch (err) {
        clipState = { status: 'failed', error: err.message.slice(0, 300) };
        console.warn(`[vision] CLIP unavailable, using built-in image features only: ${clipState.error}`);
        return null;
      } finally {
        clipLoading = null;
      }
    })();
  }
  return clipLoading;
}

/** Start loading the model in the background at server start, so the first report isn't slow. */
export function warmUpVision() {
  if (env.isTest) return;
  loadClip().catch(() => {});
}

function normalize(vec) {
  let sum = 0;
  for (const v of vec) sum += v * v;
  const n = Math.sqrt(sum) || 1;
  return Array.from(vec, (v) => +(v / n).toFixed(6));
}

export function cosine(a, b) {
  if (!a?.length || !b?.length || a.length !== b.length) return null;
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) dot += a[i] * b[i];
  return dot; // vectors are stored normalised
}

/**
 * Returns the model only if it is already loaded. While it downloads (first start can take
 * minutes on a slow connection) requests use the built-in features instead of waiting,
 * so no button in the app ever hangs on the model.
 */
function clipIfReady() {
  if (clip) return clip;
  loadClip().catch(() => {});
  return null;
}

export function clipReady() {
  return Boolean(clip);
}

async function clipImageEmbedding(buffer) {
  const c = clipIfReady();
  if (!c) return null;
  const { data, info } = await sharp(buffer, SAFE).removeAlpha().resize(224, 224, { fit: 'cover' }).raw().toBuffer({ resolveWithObject: true });
  const image = new c.RawImage(new Uint8ClampedArray(data), info.width, info.height, 3);
  const inputs = await c.processor(image);
  const { image_embeds: embeds } = await c.visionModel(inputs);
  return normalize(embeds.data);
}

/** CLIP text embedding, for matching a written description against photos. */
export async function textEmbedding(text) {
  if (!text?.trim()) return null;
  const c = clipIfReady();
  if (!c) return null;
  const inputs = c.tokenizer([`a photo of ${text.trim()}`], { padding: true, truncation: true });
  const { text_embeds: embeds } = await c.textModel(inputs);
  return normalize(embeds.data);
}

// ---- Layer 2: built-in features ----

const COLOR_NAMES = [
  ['black', [25, 25, 28]],
  ['white', [235, 235, 235]],
  ['grey', [128, 128, 128]],
  ['silver', [190, 192, 196]],
  ['red', [200, 35, 40]],
  ['maroon', [110, 25, 35]],
  ['orange', [235, 125, 30]],
  ['yellow', [240, 205, 40]],
  ['green', [50, 150, 70]],
  ['olive', [110, 115, 50]],
  ['blue', [40, 90, 190]],
  ['navy', [25, 35, 80]],
  ['purple', [120, 60, 160]],
  ['pink', [235, 130, 170]],
  ['brown', [120, 80, 45]],
  ['beige', [215, 195, 160]],
  ['gold', [205, 165, 60]],
];

export function nearestColorName([r, g, b]) {
  let best = 'grey';
  let bestD = Infinity;
  for (const [name, [cr, cg, cb]] of COLOR_NAMES) {
    const d = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

/**
 * Colour histogram (4 levels per channel = 64 bins) of the centre of the photo,
 * where the item usually is, plus the dominant colour of that region.
 */
async function colorFeatures(buffer) {
  const img = sharp(buffer, SAFE).removeAlpha();
  const meta = await img.metadata();
  const w = meta.width;
  const h = meta.height;
  const crop = { left: Math.round(w * 0.2), top: Math.round(h * 0.15), width: Math.round(w * 0.6), height: Math.round(h * 0.7) };
  const { data } = await sharp(buffer, SAFE).removeAlpha().extract(crop).resize(48, 48, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });

  const bins = new Array(64).fill(0);
  const sums = new Map();
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    bins[(r >> 6) * 16 + (g >> 6) * 4 + (b >> 6)] += 1;
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const s = sums.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    s.n += 1;
    s.r += r;
    s.g += g;
    s.b += b;
    sums.set(key, s);
  }
  const total = data.length / 3;
  const top = [...sums.values()].sort((a, b) => b.n - a.n)[0];
  return {
    histogram: bins.map((v) => +(v / total).toFixed(5)),
    dominantColor: nearestColorName([top.r / top.n, top.g / top.n, top.b / top.n]),
  };
}

/** 64-bit difference hash: a compact fingerprint of the photo's light/dark structure. */
async function dHash(buffer) {
  const { data } = await sharp(buffer, SAFE).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  let bits = '';
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) bits += data[y * 9 + x] > data[y * 9 + x + 1] ? '1' : '0';
  }
  return BigInt(`0b${bits}`).toString(16).padStart(16, '0');
}

export function histogramSimilarity(a, b) {
  if (!a?.length || !b?.length) return null;
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += Math.min(a[i], b[i]);
  return s; // histogram intersection, 0..1
}

export function hashSimilarity(a, b) {
  if (!a || !b) return null;
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let diff = 0;
  while (x) {
    diff += Number(x & 1n);
    x >>= 1n;
  }
  return 1 - diff / 64;
}

/** All features for one photo. Never throws; missing parts come back as null. */
export async function analyzePhoto(buffer) {
  const [colors, hash, embedding] = await Promise.all([
    colorFeatures(buffer).catch(() => null),
    dHash(buffer).catch(() => null),
    clipImageEmbedding(buffer).catch((err) => {
      console.warn('[vision] embedding failed:', err.message);
      return null;
    }),
  ]);
  return {
    histogram: colors?.histogram ?? null,
    dominantColor: colors?.dominantColor ?? null,
    dhash: hash,
    clip: embedding,
    clipModel: embedding ? CLIP_MODEL : null,
  };
}

/**
 * Visual similarity between two photos, 0..1, plus which method produced it.
 * CLIP cosine for matching photos of one object typically sits around 0.8-0.95 and
 * unrelated photos around 0.4-0.6, so it is rescaled onto 0..1 between those bands.
 */
export function photoSimilarity(a, b) {
  const cos = a.clip && b.clip && a.clipModel === b.clipModel ? cosine(a.clip, b.clip) : null;
  if (cos != null) return { score: clamp((cos - 0.55) / 0.35), method: 'ai' };
  const hist = histogramSimilarity(a.histogram, b.histogram);
  const hash = hashSimilarity(a.dhash, b.dhash);
  if (hist == null && hash == null) return null;
  // Colour carries most of the signal for photos taken by different people from different angles.
  const score = hist != null && hash != null ? 0.75 * hist + 0.25 * clamp((hash - 0.5) / 0.5) : hist ?? hash;
  return { score: clamp(score), method: 'basic' };
}

/** How well a written description matches a photo (CLIP only), 0..1. */
export function textPhotoSimilarity(textVec, photo) {
  const cos = cosine(textVec, photo.clip);
  if (cos == null) return null;
  return clamp((cos - 0.18) / 0.14);
}

function clamp(v, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}
