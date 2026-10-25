/**
 * Fills the board with realistic demo items so you can show the system working.
 *   npm run seed:demo           add demo items
 *   npm run seed:demo -- --reset  first remove ALL items, lost reports and matches (development only)
 *
 * Needs `npm run seed` first (campus places, offices, categories, demo accounts).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../db.js';
import { env } from '../config/env.js';
import { Block, Category, CustodyRecord, Item, PrivateDetail, User, nextRefCode, getSettings } from '../models/index.js';
import { encryptJson } from '../utils/crypto.js';
import { saveImage } from '../services/images.js';
import { analyzeItem } from '../services/matching.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PHOTOS = path.resolve(here, '../../demo/photos');
const H = 3600 * 1000;
const DAY_MS = 24 * H;

const DEMO = [
  { photo: 'backpack', cat: 'bag', title: 'Black backpack', color: 'Black', brand: 'Wildcraft', desc: 'Medium backpack with two zip compartments.', block: 'B34', spot: '2nd floor, near the lift', hoursAgo: 5, slot: 'Shelf B / Bin 12', hidden: 'Yellow guitar keychain on the front zip. DBMS notebook inside with a name on page 1.', q: [['What is attached to the front zip?', 'A yellow guitar keychain']] },
  { photo: 'phone', cat: 'phone', title: 'Blue phone in a clear case', color: 'Blue', brand: '', desc: 'Smartphone, screen locked.', block: 'LIB', spot: 'Reading hall, table 14', hoursAgo: 9, slot: 'Safe / Tray 2', hidden: 'Lock screen is a golden retriever. Metro card inside the case.', q: [['What is on the lock screen?', 'A golden retriever']] },
  { photo: 'bottle', cat: 'bottle', title: 'Purple water bottle', color: 'Purple', brand: 'Cello', desc: 'Plastic bottle with a straw lid.', block: 'B36', spot: 'Lab E-104', hoursAgo: 20, slot: 'Shelf A / Bin 3', hidden: 'Name "R.K." scratched near the base.', q: [['Is anything written on it?', 'R.K. near the base']] },
  { photo: 'umbrella', cat: 'other', title: 'Green folding umbrella', color: 'Green', brand: '', desc: 'Compact umbrella.', block: 'FC1', spot: 'Table near the juice counter', hoursAgo: 30, slot: 'Shelf C / Bin 1', hidden: 'One spoke is bent; brand tag reads "Sun Brand".', q: [['Is it damaged anywhere?', 'One bent spoke']] },
  { photo: 'wallet', cat: 'wallet', title: 'Brown leather wallet', color: 'Brown', brand: 'Woodland', desc: 'Bifold wallet.', block: 'MGMT', spot: 'Seminar hall, row 3', hoursAgo: 44, slot: 'Safe / Tray 1', hidden: '₹350 in cash, an SBI card and a photo of two kids.', q: [['How much cash was inside?', '₹350'], ['Which bank card is inside?', 'SBI']] },
  { photo: 'keys', cat: 'keys', title: 'Three keys with a red keychain', color: 'Silver', brand: '', desc: 'Small key ring.', block: 'PK2', spot: 'Near bike stand B', hoursAgo: 52, slot: 'Shelf A / Hook 5', hidden: 'One key is for a Honda scooter. Keychain says "Shimla".', q: [['What does the keychain say?', 'Shimla']] },
  { photo: 'laptop', cat: 'laptop', title: 'Dark grey laptop', color: 'Grey', brand: 'Dell', desc: 'Dell Inspiron, closed.', block: 'LIB', spot: 'Charging point near the stairs', hoursAgo: 70, slot: 'Locker 2', hidden: 'Login screen name is "Priya". NASA sticker under the lid.', q: [['What name is on the login screen?', 'Priya']] },
  { photo: 'idcard', cat: 'id-card', title: 'Student ID card on a blue lanyard', color: 'Blue', brand: '', desc: 'College ID card.', block: 'MESS1', spot: 'Counter 2', hoursAgo: 3, slot: 'ID tray', hidden: 'Name and registration number printed on it.', q: [['What is your registration number?', 'Check against the card']] },
  { photo: 'hoodie', cat: 'clothing', title: 'Grey hoodie', color: 'Grey', brand: 'H&M', desc: 'Pullover hoodie, size M.', block: 'ROBO', spot: 'Bench by the fountain', hoursAgo: 96, slot: 'Shelf D / Bin 2', hidden: 'Hostel room key in the front pocket. Small paint stain on the left cuff.', q: [['What was in the front pocket?', 'A room key']] },
  { photo: 'earbuds', cat: 'earphones', title: 'White earbuds case', color: 'White', brand: 'boAt', desc: 'Wireless earbuds in a charging case.', block: 'SPC', spot: 'Badminton court benches', hoursAgo: 14, slot: 'Safe / Tray 3', hidden: 'Left earbud missing its tip. Paired device name "Aman\'s Phone".', q: [['Which earbud is damaged?', 'Left one, missing tip']] },
  { photo: 'notebook', cat: 'books', title: 'Red spiral notebook', color: 'Red', brand: 'Classmate', desc: 'A4 spiral notebook.', block: 'LAW', spot: 'Room L-201', hoursAgo: 120, slot: 'Shelf B / Bin 4', hidden: 'Constitutional Law notes; name on the first page.', q: [['Which subject are the notes for?', 'Constitutional Law']] },
];

async function main() {
  if (env.isProd && process.env.SEED_DEMO !== 'true') throw new Error('Demo data is for development only (set SEED_DEMO=true for a demo site).');
  await connectDb();
  const reset = process.argv.includes('--reset');
  if (reset) {
    const db = mongoose.connection.db;
    for (const c of ['items', 'privatedetails', 'lostreports', 'matchsuggestions', 'visionfeatures', 'custodyrecords', 'claims', 'appointments', 'handovers', 'counters']) {
      await db.collection(c).deleteMany({}).catch(() => {});
    }
    console.log('Removed existing items, lost reports and matches.');
    // Places and offices hidden only because old items used them can now go.
    const { SecurityOffice } = await import('../models/index.js');
    for (const o of await SecurityOffice.find({ active: false })) await SecurityOffice.deleteOne({ _id: o._id });
    for (const b of await Block.find({ active: false })) {
      if (!(await SecurityOffice.exists({ block: b._id }))) await Block.deleteOne({ _id: b._id });
    }
  }

  const [finder, officer, settings] = await Promise.all([
    User.findOne({ email: 'student@demo.edu' }),
    User.findOne({ email: 'officer@demo.edu' }),
    getSettings(),
  ]);
  if (!finder || !officer) throw new Error('Run `npm run seed` first.');

  for (const d of DEMO) {
    const [category, block] = await Promise.all([Category.findOne({ slug: d.cat }), Block.findOne({ code: d.block })]);
    if (!category || !block) {
      console.warn(`Skipping ${d.title}: missing category ${d.cat} or block ${d.block}`);
      continue;
    }
    const buf = await fs.readFile(path.join(PHOTOS, `${d.photo}.jpg`));
    const finderPhoto = { ...(await saveImage(buf, 'public', 'items')), takenBy: 'finder' };
    const officerPhoto = { ...(await saveImage(buf, 'public', 'items')), takenBy: 'officer' };
    const locationPhoto = { ...(await saveImage(buf, 'private', 'locations')), takenBy: 'finder' };
    const foundAt = new Date(Date.now() - d.hoursAgo * H);
    const receivedAt = new Date(foundAt.getTime() + 0.5 * H);

    const item = await Item.create({
      refCode: await nextRefCode('LF'),
      category: category._id,
      title: d.title,
      description: d.desc,
      color: d.color,
      brand: d.brand,
      foundBlock: block._id,
      foundSpot: d.spot,
      foundAt,
      finderPhotos: [finderPhoto],
      officerPhotos: [officerPhoto],
      locationPhoto,
      reporter: finder._id,
      office: block.nearestOffice,
      dropOffDeadline: new Date(foundAt.getTime() + settings.dropOffHours * H),
      status: 'in_custody',
      custody: { receivedBy: officer._id, receivedAt, storageSlot: d.slot, conditionNote: 'Good' },
    });
    await PrivateDetail.create({
      item: item._id,
      sealed: encryptJson({ hiddenDetails: d.hidden, questions: d.q.map(([question, answer]) => ({ question, answer })) }),
      updatedBy: finder._id,
    });
    await CustodyRecord.create({ item: item._id, action: 'reported', fromUser: finder._id, office: block.nearestOffice, note: `Found at ${block.name}, ${d.spot}`, at: foundAt });
    await CustodyRecord.create({ item: item._id, action: 'received', fromUser: finder._id, officer: officer._id, office: block.nearestOffice, storageSlot: d.slot, at: receivedAt });
    await analyzeItem(item._id);
    console.log(`  ${item.refCode}  ${d.title}`);
  }
  console.log(`Added ${DEMO.length} demo items to the board.`);
  if (!process.argv.includes('--no-history')) await seedHistory(finder, officer);
  await disconnectDb();
}

/**
 * About 90 days of past activity, so the reports page has real-looking numbers:
 * items found across campus at realistic times, most returned, some unclaimed or disposed,
 * a few failed verifications. Inserted directly with past dates.
 */
async function seedHistory(finder, officer) {
  const db = mongoose.connection.db;
  const [blocks, categories, owners] = await Promise.all([
    Block.find({ active: true }),
    Category.find({ active: true }),
    User.find({ email: { $in: ['owner@demo.edu', 'admin@demo.edu'] } }),
  ]);
  const weight = { LIB: 9, B34: 8, FC1: 7, FC3: 5, MESS1: 6, MALL: 5, B36: 5, MGMT: 4, LAW: 3, ROBO: 3, SPC: 4, PK2: 3, BH2: 3, GH12: 3, AUD1: 2, B32: 4, B33: 4, B38: 4 };
  const pool = blocks.flatMap((b) => Array(weight[b.code] ?? 1).fill(b));
  const catWeight = { 'id-card': 8, bottle: 7, phone: 5, earphones: 5, wallet: 4, keys: 4, bag: 3, charger: 4, books: 3, clothing: 3, laptop: 1, jewellery: 2, other: 2 };
  const cats = categories.flatMap((c) => Array(catWeight[c.slug] ?? 1).fill(c));
  const titles = { 'id-card': 'Student ID card', bottle: 'Water bottle', phone: 'Phone', earphones: 'Earbuds case', wallet: 'Wallet', keys: 'Bunch of keys', bag: 'Backpack', charger: 'Phone charger', books: 'Notebook', clothing: 'Jacket', laptop: 'Laptop', jewellery: 'Watch', other: 'Umbrella' };
  const colours = ['Black', 'Blue', 'Grey', 'White', 'Red', 'Green', 'Brown'];
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const hourWeights = [0, 0, 0, 0, 0, 0, 1, 2, 4, 7, 8, 8, 9, 10, 8, 7, 7, 6, 5, 4, 3, 2, 1, 0];
  const hours = hourWeights.flatMap((w, h) => Array(w).fill(h));

  const items = [];
  const claims = [];
  const custody = [];
  const disposals = [];
  for (let i = 0; i < 140; i += 1) {
    const daysAgo = 3 + Math.floor(rand() * 87);
    const day = new Date(Date.now() - daysAgo * DAY_MS);
    if ([0, 6].includes(day.getDay()) && rand() < 0.6) continue; // quieter weekends
    day.setHours(pick(hours), Math.floor(rand() * 60), 0, 0);
    const block = pick(pool);
    const cat = pick(cats);
    const receivedAt = new Date(day.getTime() + (0.3 + rand() * 3) * H);
    const roll = rand();
    const status = roll < 0.72 ? 'returned' : roll < 0.8 && daysAgo > 60 ? 'disposed' : roll < 0.86 && daysAgo > 60 ? 'unclaimed' : 'returned';
    const returnedAt = status === 'returned' ? new Date(receivedAt.getTime() + (2 + rand() ** 2 * 120) * H) : null;
    const _id = new mongoose.Types.ObjectId();
    const yymm = `${String(day.getFullYear()).slice(2)}${String(day.getMonth() + 1).padStart(2, '0')}`;
    items.push({
      _id,
      refCode: `LF-${yymm}-${String(5000 + i).padStart(4, '0')}`,
      category: cat._id,
      title: `${pick(colours)} ${titles[cat.slug] ?? cat.name}`.replace('White Student', 'Student'),
      description: '',
      color: '',
      brand: '',
      foundBlock: block._id,
      foundSpot: '',
      foundAt: day,
      finderPhotos: [],
      officerPhotos: [],
      locationPhoto: null,
      reporter: finder._id,
      office: block.nearestOffice,
      dropOffDeadline: new Date(day.getTime() + 24 * H),
      status,
      custody: { receivedBy: officer._id, receivedAt, storageSlot: `Shelf ${'ABCD'[i % 4]} / Bin ${1 + (i % 20)}`, conditionNote: '' },
      detectedColor: '',
      returnedAt,
      unclaimedAt: status === 'unclaimed' || status === 'disposed' ? new Date(receivedAt.getTime() + 60 * DAY_MS) : null,
      disposedAt: status === 'disposed' ? new Date(receivedAt.getTime() + 62 * DAY_MS) : null,
      holdUntil: null,
      createdAt: day,
      updatedAt: returnedAt ?? receivedAt,
    });
    custody.push({ item: _id, action: 'reported', fromUser: finder._id, office: block.nearestOffice, storageSlot: '', note: `Found at ${block.name}`, at: day });
    custody.push({ item: _id, action: 'received', fromUser: finder._id, officer: officer._id, office: block.nearestOffice, storageSlot: 'Shelf', note: '', at: receivedAt });
    if (status === 'returned') {
      const owner = pick(owners);
      // some items had a failed claimant before the real owner
      if (rand() < 0.1) {
        claims.push({ item: _id, claimant: owners[0]._id, statement: '', status: 'rejected', verification: { officer: officer._id, at: returnedAt, results: [], passed: false, note: 'Answers did not match' }, decidedAt: returnedAt, createdAt: receivedAt, updatedAt: returnedAt });
      }
      claims.push({ item: _id, claimant: owner._id, statement: '', status: 'completed', verification: { officer: officer._id, at: returnedAt, results: [], passed: true, note: '' }, decidedAt: returnedAt, createdAt: receivedAt, updatedAt: returnedAt });
      custody.push({ item: _id, action: 'handed_over', officer: officer._id, toUser: owner._id, office: block.nearestOffice, storageSlot: '', note: 'Verified owner, OTP confirmed', at: returnedAt });
    } else if (rand() < 0.05) {
      claims.push({ item: _id, claimant: owners[0]._id, statement: '', status: 'no_show', verification: { passed: null, results: [] }, decidedAt: receivedAt, createdAt: receivedAt, updatedAt: receivedAt });
    }
    if (status === 'disposed') {
      const at = new Date(receivedAt.getTime() + 62 * DAY_MS);
      disposals.push({ item: _id, method: pick(['donated', 'recycled', 'destroyed']), recipient: 'Goonj NGO', approvedBy: officer._id, note: '', at });
      custody.push({ item: _id, action: 'disposed', officer: officer._id, office: block.nearestOffice, storageSlot: '', note: 'Disposed after the unclaimed period', at });
    }
  }
  // Some owners reported their item lost first and were matched to it
  const lostReports = [];
  const suggestions = [];
  for (const it of items.filter((x) => x.status === 'returned').slice(0, 30)) {
    const _id = new mongoose.Types.ObjectId();
    const createdAt = new Date(it.foundAt.getTime() - (1 + rand() * 5) * H);
    lostReports.push({ _id, owner: owners[0]._id, category: it.category, title: it.title, description: '', color: '', brand: '', lostBlock: it.foundBlock, lostSpot: '', lostFrom: new Date(createdAt.getTime() - 3 * H), lostTo: createdAt, photos: [], status: 'recovered', lastMatchedAt: it.custody.receivedAt, createdAt, updatedAt: it.returnedAt });
    if (rand() < 0.85) suggestions.push({ lostReport: _id, item: it._id, score: 0.7 + rand() * 0.25, reasons: ['Same type of item'], status: 'claimed', createdAt: it.custody.receivedAt, updatedAt: it.returnedAt });
  }
  for (let k = 0; k < 6; k += 1) {
    const createdAt = new Date(Date.now() - (5 + rand() * 60) * DAY_MS);
    lostReports.push({ owner: owners[0]._id, category: pick(categories)._id, title: 'Lost item', description: '', color: '', brand: '', lostBlock: pick(blocks)._id, lostSpot: '', lostFrom: createdAt, lostTo: createdAt, photos: [], status: 'closed', lastMatchedAt: createdAt, createdAt, updatedAt: createdAt });
  }
  await db.collection('lostreports').insertMany(lostReports);
  if (suggestions.length) await db.collection('matchsuggestions').insertMany(suggestions);
  await db.collection('items').insertMany(items);
  if (claims.length) await db.collection('claims').insertMany(claims);
  await db.collection('custodyrecords').insertMany(custody);
  if (disposals.length) await db.collection('disposalrecords').insertMany(disposals);
  console.log(`Added ${items.length} past items (90 days of history) for the reports page.`);
}

main().catch(async (err) => {
  console.error(err.message);
  await disconnectDb();
  process.exit(1);
});
