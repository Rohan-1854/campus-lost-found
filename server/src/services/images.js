import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import sharp from 'sharp';
import multer from 'multer';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { HttpError } from '../utils/http.js';

export const UPLOAD_ROOT = path.resolve(env.uploadDir);

/**
 * Where photos are kept:
 *   disk (default)  the uploads/ folder; right for running on your own computer or a server with a disk
 *   db              inside MongoDB (GridFS); right for free cloud hosts whose disk is wiped on every deploy
 */
const STORAGE = (process.env.PHOTO_STORAGE || 'disk').toLowerCase() === 'db' ? 'db' : 'disk';
export const photoStorage = STORAGE;

let bucket = null;
function gridfs() {
  if (!bucket) bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'photos' });
  return bucket;
}

async function writeStored(rel, data) {
  if (STORAGE === 'db') {
    await new Promise((resolve, reject) => {
      const up = gridfs().openUploadStream(rel, { metadata: { contentType: 'image/jpeg' } });
      up.once('finish', resolve).once('error', reject);
      up.end(data);
    });
    return;
  }
  const abs = path.join(UPLOAD_ROOT, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, data);
}

/** Reads a stored photo's bytes, or null if it is missing. */
export async function readImage(rel) {
  if (!rel) return null;
  if (STORAGE === 'db') {
    const files = await gridfs().find({ filename: rel }).limit(1).toArray();
    if (!files.length) return null;
    const chunks = [];
    for await (const c of gridfs().openDownloadStream(files[0]._id)) chunks.push(c);
    return Buffer.concat(chunks);
  }
  return fs.readFile(path.join(UPLOAD_ROOT, rel)).catch(() => null);
}

// "public" photos can appear on the found-items board; "private" ones only for security/admin.
export const VISIBILITY = ['public', 'private'];

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

/** Multer instance that keeps uploads in memory so nothing raw ever touches disk. */
export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 6, fields: 30, fieldSize: 64 * 1024, parts: 40 },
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
    // limitInputPixels stops "decompression bomb" files (tiny file, gigantic image) from eating memory.
    pipeline = sharp(buffer, { failOn: 'error', limitInputPixels: 50_000_000 })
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
  await writeStored(rel, data);
  return { path: rel, width: info.width, height: info.height };
}

export async function deleteImage(rel) {
  if (!rel) return;
  if (STORAGE === 'db') {
    const files = await gridfs().find({ filename: rel }).toArray();
    for (const f of files) await gridfs().delete(f._id).catch(() => {});
    return;
  }
  await fs.rm(path.join(UPLOAD_ROOT, rel), { force: true });
}
