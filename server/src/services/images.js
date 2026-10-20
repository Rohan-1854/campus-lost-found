import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import multer from 'multer';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';

export const UPLOAD_ROOT = path.resolve(env.uploadDir);

// "public" photos can appear on the found-items board; "private" ones only for security/admin.
export const VISIBILITY = ['public', 'private'];

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

/** Multer instance that keeps uploads in memory so nothing raw ever touches disk. */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 6 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED.has(file.mimetype)) {
      return cb(new HttpError(400, 'Photos must be JPG, PNG, WEBP or HEIC.'));
    }
    return cb(null, true);
  },
});

/**
 * Re-encodes an uploaded image: auto-rotates, resizes, and drops ALL metadata
 * (EXIF GPS coordinates, camera serials, timestamps) before anything is written to disk.
 */
export async function saveImage(buffer, visibility, folder) {
  if (!VISIBILITY.includes(visibility)) throw new Error(`Bad visibility ${visibility}`);
  let pipeline;
  try {
    pipeline = sharp(buffer, { failOn: 'error' })
      .rotate() // apply EXIF orientation, then metadata is discarded below
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true });
  } catch {
    throw new HttpError(400, 'That photo could not be read. Try taking it again.');
  }
  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true }).catch(() => {
    throw new HttpError(
      400,
      'That photo could not be read. If it is an iPhone HEIC photo, use the Take photo button instead, or set the iPhone camera to Most Compatible.'
    );
  });

  const name = `${crypto.randomUUID()}.jpg`;
  const rel = path.posix.join(visibility, folder, name);
  const abs = path.join(UPLOAD_ROOT, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, data);
  return { path: rel, width: info.width, height: info.height };
}

export async function deleteImage(rel) {
  if (!rel) return;
  await fs.rm(path.join(UPLOAD_ROOT, rel), { force: true });
}
