/**
 * Used when deploying: loads the campus places, offices and item types the first time the
 * app starts on an empty database. With SEED_DEMO=true it also loads the demo accounts and items.
 * Does nothing on later starts, so real data is never touched.
 */
import { spawnSync } from 'node:child_process';
import mongoose from 'mongoose';
import { connectDb } from '../db.js';
import { Block, User } from '../models/index.js';

await connectDb();
const empty = (await Block.estimatedDocumentCount()) === 0;
// ADMIN_EMAIL: the first administrator. They sign in with this email and get the admin role.
const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
if (adminEmail) {
  await User.updateOne({ email: adminEmail }, { $set: { role: 'admin', isActive: true }, $setOnInsert: { email: adminEmail } }, { upsert: true });
  console.log(`[setup] ${adminEmail} is an admin`);
}
await mongoose.disconnect();

if (empty) {
  console.log('[setup] empty database: loading campus places, security offices and item types');
  const run = (file, args = []) => spawnSync(process.execPath, [file, ...args], { stdio: 'inherit', env: process.env }).status === 0;
  if (!run('src/seed.js')) process.exit(1);
  if (process.env.SEED_DEMO === 'true') {
    console.log('[setup] SEED_DEMO=true: loading demo accounts and items');
    // Demo data is a nice-to-have: if it fails, the app still starts.
    if (!run('src/scripts/seed-demo.js', ['--reset'])) console.warn('[setup] demo items could not be loaded; continuing without them');
  }
} else {
  console.log('[setup] database already set up');
}
