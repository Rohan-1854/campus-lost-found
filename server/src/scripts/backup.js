/**
 * Encrypted backup of the whole database (records and photos kept in the database).
 *
 *   BACKUP_KEY=... MONGO_URI=... node src/scripts/backup.js [output-folder]
 *
 * The file is compressed and encrypted with BACKUP_KEY (AES-256-GCM), so it is safe to keep
 * in GitHub or cloud storage: without the key it can't be read. Keep BACKUP_KEY somewhere safe,
 * separately from the backups. Restore with src/scripts/restore.js.
 *
 * File layout: "LFBAK1" | 12-byte IV | encrypted gzip of JSON lines | 16-byte auth tag.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import mongoose from 'mongoose';

export const MAGIC = Buffer.from('LFBAK1');

export function backupKey() {
  const raw = process.env.BACKUP_KEY || '';
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('BACKUP_KEY must be 32 random bytes, base64 encoded. Make one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"');
  }
  return key;
}

async function* lines(db) {
  const { EJSON } = mongoose.mongo.BSON;
  const collections = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((n) => !n.startsWith('system.'))
    .sort();
  yield JSON.stringify({ meta: { app: 'campus-lost-found', version: 1, at: new Date().toISOString(), collections } }) + '\n';
  for (const name of collections) {
    let n = 0;
    for await (const doc of db.collection(name).find({}, { batchSize: 200 })) {
      yield JSON.stringify({ c: name, d: EJSON.serialize(doc, { relaxed: false }) }) + '\n';
      n += 1;
    }
    console.log(`  ${name}: ${n}`);
  }
}

export async function backup(outDir = 'backups') {
  const key = backupKey();
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is not set.');
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const file = path.join(outDir, `campus-lf-backup-${stamp}.lfbak`);

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const out = fs.createWriteStream(file);
  out.write(MAGIC);
  out.write(iv);
  console.log(`Backing up ${db.databaseName}...`);
  try {
    await pipeline(Readable.from(lines(db)), zlib.createGzip({ level: 9 }), cipher, out, { end: false });
    await new Promise((resolve, reject) => out.end(cipher.getAuthTag(), (err) => (err ? reject(err) : resolve())));
  } finally {
    await mongoose.disconnect();
  }
  const size = fs.statSync(file).size;
  console.log(`Saved ${file} (${(size / 1024 / 1024).toFixed(2)} MB, encrypted).`);
  return file;
}

if (process.argv[1]?.endsWith('backup.js')) {
  backup(process.argv[2]).catch((err) => {
    console.error(`Backup failed: ${err.message}`);
    process.exit(1);
  });
}
