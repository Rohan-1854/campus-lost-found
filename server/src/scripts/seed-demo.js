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

const DEMO = [
  { photo: 'backpack', cat: 'bag', title: 'Black backpack', color: 'Black', brand: 'Wildcraft', desc: 'Medium backpack with two zip compartments.', block: 'CSE', spot: '2nd floor, near the lift', hoursAgo: 5, slot: 'Shelf B / Bin 12', hidden: 'Yellow guitar keychain on the front zip. DBMS notebook inside with a name on page 1.', q: [['What is attached to the front zip?', 'A yellow guitar keychain']] },
  { photo: 'phone', cat: 'phone', title: 'Blue phone in a clear case', color: 'Blue', brand: '', desc: 'Smartphone, screen locked.', block: 'LIB', spot: 'Reading hall, table 14', hoursAgo: 9, slot: 'Safe / Tray 2', hidden: 'Lock screen is a golden retriever. Metro card inside the case.', q: [['What is on the lock screen?', 'A golden retriever']] },
  { photo: 'bottle', cat: 'bottle', title: 'Purple water bottle', color: 'Purple', brand: 'Cello', desc: 'Plastic bottle with a straw lid.', block: 'ECE', spot: 'Lab E-104', hoursAgo: 20, slot: 'Shelf A / Bin 3', hidden: 'Name "R.K." scratched near the base.', q: [['Is anything written on it?', 'R.K. near the base']] },
  { photo: 'umbrella', cat: 'other', title: 'Green folding umbrella', color: 'Green', brand: '', desc: 'Compact umbrella.', block: 'FC1', spot: 'Table near the juice counter', hoursAgo: 30, slot: 'Shelf C / Bin 1', hidden: 'One spoke is bent; brand tag reads "Sun Brand".', q: [['Is it damaged anywhere?', 'One bent spoke']] },
  { photo: 'wallet', cat: 'wallet', title: 'Brown leather wallet', color: 'Brown', brand: 'Woodland', desc: 'Bifold wallet.', block: 'MGT', spot: 'Seminar hall, row 3', hoursAgo: 44, slot: 'Safe / Tray 1', hidden: '₹350 in cash, an SBI card and a photo of two kids.', q: [['How much cash was inside?', '₹350'], ['Which bank card is inside?', 'SBI']] },
  { photo: 'keys', cat: 'keys', title: 'Three keys with a red keychain', color: 'Silver', brand: '', desc: 'Small key ring.', block: 'PKG-M', spot: 'Near bike stand B', hoursAgo: 52, slot: 'Shelf A / Hook 5', hidden: 'One key is for a Honda scooter. Keychain says "Shimla".', q: [['What does the keychain say?', 'Shimla']] },
  { photo: 'laptop', cat: 'laptop', title: 'Dark grey laptop', color: 'Grey', brand: 'Dell', desc: 'Dell Inspiron, closed.', block: 'LIB', spot: 'Charging point near the stairs', hoursAgo: 70, slot: 'Locker 2', hidden: 'Login screen name is "Priya". NASA sticker under the lid.', q: [['What name is on the login screen?', 'Priya']] },
  { photo: 'idcard', cat: 'id-card', title: 'Student ID card on a blue lanyard', color: 'Blue', brand: '', desc: 'College ID card.', block: 'MESS-B', spot: 'Counter 2', hoursAgo: 3, slot: 'ID tray', hidden: 'Name and registration number printed on it.', q: [['What is your registration number?', 'Check against the card']] },
  { photo: 'hoodie', cat: 'clothing', title: 'Grey hoodie', color: 'Grey', brand: 'H&M', desc: 'Pullover hoodie, size M.', block: 'PARK-C', spot: 'Bench by the fountain', hoursAgo: 96, slot: 'Shelf D / Bin 2', hidden: 'Hostel room key in the front pocket. Small paint stain on the left cuff.', q: [['What was in the front pocket?', 'A room key']] },
  { photo: 'earbuds', cat: 'earphones', title: 'White earbuds case', color: 'White', brand: 'boAt', desc: 'Wireless earbuds in a charging case.', block: 'SPT', spot: 'Badminton court benches', hoursAgo: 14, slot: 'Safe / Tray 3', hidden: 'Left earbud missing its tip. Paired device name "Aman\'s Phone".', q: [['Which earbud is damaged?', 'Left one, missing tip']] },
  { photo: 'notebook', cat: 'books', title: 'Red spiral notebook', color: 'Red', brand: 'Classmate', desc: 'A4 spiral notebook.', block: 'LAW', spot: 'Room L-201', hoursAgo: 120, slot: 'Shelf B / Bin 4', hidden: 'Constitutional Law notes; name on the first page.', q: [['Which subject are the notes for?', 'Constitutional Law']] },
];

async function main() {
  if (env.isProd) throw new Error('Demo data is for development only.');
  await connectDb();
  const reset = process.argv.includes('--reset');
  if (reset) {
    const db = mongoose.connection.db;
    for (const c of ['items', 'privatedetails', 'lostreports', 'matchsuggestions', 'visionfeatures', 'custodyrecords', 'claims', 'appointments', 'handovers', 'counters']) {
      await db.collection(c).deleteMany({}).catch(() => {});
    }
    console.log('Removed existing items, lost reports and matches.');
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
  await disconnectDb();
}

main().catch(async (err) => {
  console.error(err.message);
  await disconnectDb();
  process.exit(1);
});
