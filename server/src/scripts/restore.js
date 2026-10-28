/**
 * Restores a backup made by backup.js. REPLACES the data in the target database.
 *
 *   BACKUP_KEY=... MONGO_URI=... node src/scripts/restore.js <file.lfbak> --yes
 *
 * Without --yes it only checks the file (key correct, not damaged) and lists what is inside.
 * The app's ENCRYPTION_KEY must be the same one the backed-up site used, or hidden details
 * in the restored data can't be opened.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import readline from 'node:readline';
import zlib from 'node:zlib';
import mongoose from 'mongoose';
import { MAGIC, backupKey } from './backup.js';

const TAG = 16;

function openBackup(file, key) {
  const size = fs.statSync(file).size;
  const fd = fs.openSync(file, 'r');
  const head = Buffer.alloc(MAGIC.length + 12);
  fs.readSync(fd, head, 0, head.length, 0);
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('This is not a Campus Lost & Found backup file.');
  const tag = Buffer.alloc(TAG);
  fs.readSync(fd, tag, 0, TAG, size - TAG);
  fs.closeSync(fd);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, head.subarray(MAGIC.length));
  decipher.setAuthTag(tag);
  const body = fs.createReadStream(file, { start: head.length, end: size - TAG - 1 });
  const gunzip = zlib.createGunzip();
  const fail = (err) => gunzip.destroy(new Error(/auth|decrypt/i.test(err.message) ? 'Wrong BACKUP_KEY, or the file is damaged.' : err.message));
  body.on('error', fail);
  decipher.on('error', fail);
  body.pipe(decipher).pipe(gunzip);
  return readline.createInterface({ input: gunzip, crlfDelay: Infinity });
}

export async function restore(file, { apply = false } = {}) {
  const key = backupKey();
  if (!file || !fs.existsSync(file)) throw new Error('Give the backup file to restore.');
  const { EJSON } = mongoose.mongo.BSON;

  // Pass 1: read the whole file. The auth tag is only checked at the end, so nothing is
  // written until we know the file is genuine and complete.
  let meta = null;
  const counts = {};
  for await (const line of openBackup(file, key)) {
    if (!line) continue;
    const row = JSON.parse(line);
    if (row.meta) meta = row.meta;
    else counts[row.c] = (counts[row.c] ?? 0) + 1;
  }
  if (!meta) throw new Error('The backup file is empty or damaged.');
  console.log(`Backup from ${meta.at}:`);
  for (const [c, n] of Object.entries(counts)) console.log(`  ${c}: ${n}`);
  if (!apply) {
    console.log('\nThe file is valid. Run again with --yes to replace the database with it.');
    return { meta, counts, applied: false };
  }

  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is not set.');
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  try {
    for (const c of meta.collections) await db.collection(c).deleteMany({});
    let batch = [];
    let current = null;
    const flush = async () => {
      if (batch.length) await db.collection(current).insertMany(batch, { ordered: false });
      batch = [];
    };
    for await (const line of openBackup(file, key)) {
      if (!line) continue;
      const row = JSON.parse(line);
      if (row.meta) continue;
      if (row.c !== current) {
        await flush();
        current = row.c;
      }
      batch.push(EJSON.deserialize(row.d, { relaxed: false }));
      if (batch.length >= 500) await flush();
    }
    await flush();
  } finally {
    await mongoose.disconnect();
  }
  console.log('Restored. Restart the app.');
  return { meta, counts, applied: true };
}

if (process.argv[1]?.endsWith('restore.js')) {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  restore(file, { apply: process.argv.includes('--yes') }).catch((err) => {
    console.error(`Restore failed: ${err.message}`);
    process.exit(1);
  });
}
