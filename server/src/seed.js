/**
 * Seeds reference data: campus blocks, security offices, categories, settings and demo accounts.
 * Safe to re-run: existing records (matched by code/name/email) are updated, not duplicated.
 *
 * The places below are Lovely Professional University's buildings and areas.
 * Places and offices not in these lists (for example the earlier sample places) are removed,
 * or hidden if something still refers to them.
 *
 *   npm run seed
 */
import { connectDb, disconnectDb } from './db.js';
import { Block, Category, Item, LostReport, SecurityOffice, User, getSettings } from './models/index.js';

// Lovely Professional University, Phagwara. Places and map positions taken from Google Maps
// (named listings, or read off the map's labels to within about 10 m). Edit them any time in
// Admin > Campus setup, or paste a spreadsheet into Import places.
const BLOCKS = [
  { code: 'B01', name: 'Block 1', type: 'academic', location: { lat: 31.25853, lng: 75.70872 } },
  { code: 'B02', name: 'Block 2', type: 'academic', location: { lat: 31.2578, lng: 75.70781 } },
  { code: 'B12', name: 'Block 12 (Lovely Unipolis)', type: 'academic', location: { lat: 31.25511, lng: 75.70457 } },
  { code: 'B14', name: 'Block 14', type: 'academic', location: { lat: 31.25439, lng: 75.70562 } },
  { code: 'B18', name: 'Block 18 (Humanities and Education)', type: 'academic', location: { lat: 31.2552, lng: 75.70374 } },
  { code: 'B25', name: 'Block 25', type: 'academic', location: { lat: 31.25286, lng: 75.70232 } },
  { code: 'B26', name: 'Block 26', type: 'academic', location: { lat: 31.25248, lng: 75.7029 } },
  { code: 'B27', name: 'Block 27', type: 'academic', location: { lat: 31.25247, lng: 75.7033 } },
  { code: 'B28', name: 'Block 28', type: 'academic', location: { lat: 31.25248, lng: 75.70371 } },
  { code: 'B30', name: 'Block 30 (Division of Admissions)', type: 'administrative', location: { lat: 31.25271, lng: 75.70478 } },
  { code: 'B32', name: 'Block 32 (Career Services)', type: 'academic', location: { lat: 31.25206, lng: 75.70481 } },
  { code: 'B33', name: 'Block 33', type: 'academic', location: { lat: 31.25162, lng: 75.7048 } },
  { code: 'B34', name: 'Block 34 (School of Computer Science and Engineering)', type: 'academic', location: { lat: 31.25129, lng: 75.70476 } },
  { code: 'B35', name: 'Block 35', type: 'academic', location: { lat: 31.25137, lng: 75.70418 } },
  { code: 'B36', name: 'Block 36 (Electronics and Electrical Engineering)', type: 'academic', location: { lat: 31.25158, lng: 75.70412 } },
  { code: 'B37', name: 'Block 37', type: 'academic', location: { lat: 31.25191, lng: 75.70352 } },
  { code: 'B38', name: 'Block 38 (Computer Applications)', type: 'academic', location: { lat: 31.2522, lng: 75.70312 } },
  { code: 'B39', name: 'Block 39 (Innovation Studio)', type: 'academic', location: { lat: 31.25111, lng: 75.70534 } },
  { code: 'B51A', name: 'Block 51A', type: 'academic', location: { lat: 31.24852, lng: 75.7002 } },
  { code: 'B55', name: 'Block 55 (Mechanical Engineering)', type: 'academic', location: { lat: 31.24704, lng: 75.70346 } },
  { code: 'B56', name: 'Block 56 (Bioengineering and Biosciences)', type: 'academic', location: { lat: 31.2467, lng: 75.7035 } },
  { code: 'B57', name: 'Block 57 (School of Agriculture)', type: 'academic', location: { lat: 31.24622, lng: 75.70363 } },
  { code: 'BIO', name: 'School of Biosciences and Bioengineering', type: 'academic', location: { lat: 31.25269, lng: 75.70374 } },
  { code: 'LAW', name: 'School of Law', type: 'academic', location: { lat: 31.25412, lng: 75.69978 } },
  { code: 'ARCH', name: 'School of Architecture Planning and Design', type: 'academic', location: { lat: 31.25687, lng: 75.70725 } },
  { code: 'DES3', name: 'School of Design III (Multimedia and Animation)', type: 'academic', location: { lat: 31.2568, lng: 75.70738 } },
  { code: 'PID', name: 'Product and Industrial Block', type: 'academic', location: { lat: 31.25661, lng: 75.70652 } },
  { code: 'LIB', name: 'Central Library', type: 'academic', location: { lat: 31.25453, lng: 75.70129 } },
  { code: 'MGMT', name: 'Management Block', type: 'academic', location: { lat: 31.25475, lng: 75.69936 } },
  { code: 'CHAN', name: 'The Chancellery', type: 'administrative', location: { lat: 31.25247, lng: 75.70465 } },
  { code: 'DSW', name: 'Division of Student Welfare', type: 'administrative', location: { lat: 31.25518, lng: 75.70607 } },
  { code: 'AUD1', name: 'Shanti Devi Mittal Auditorium', type: 'other', location: { lat: 31.25205, lng: 75.70411 } },
  { code: 'AUD2', name: 'Sh. Baldevraj Mittal Auditorium', type: 'other', location: { lat: 31.25845, lng: 75.70787 } },
  { code: 'BH1', name: 'Boys Hostel 1', type: 'hostel', location: { lat: 31.25137, lng: 75.70035 } },
  { code: 'BH2', name: 'Boys Hostel 2', type: 'hostel', location: { lat: 31.24982, lng: 75.70058 } },
  { code: 'BH3', name: 'Boys Hostel 3', type: 'hostel', location: { lat: 31.24964, lng: 75.70015 } },
  { code: 'BH6', name: 'Boys Hostel 6', type: 'hostel', location: { lat: 31.24834, lng: 75.70412 } },
  { code: 'BH7', name: 'Boys Hostel 7', type: 'hostel', location: { lat: 31.24944, lng: 75.69825 } },
  { code: 'BH9', name: 'Boys Hostel 9 (approximate)', type: 'hostel', location: { lat: 31.24914, lng: 75.70808 } },
  { code: 'BS11', name: 'Boys Studio 11', type: 'hostel', location: { lat: 31.24918, lng: 75.70712 } },
  { code: 'BS13', name: 'Boys Studio 13', type: 'hostel', location: { lat: 31.2484, lng: 75.70792 } },
  { code: 'GH12', name: 'Girls Hostel 12', type: 'hostel', location: { lat: 31.25828, lng: 75.70427 } },
  { code: 'BHX', name: 'Boys Hostel (number not shown on map)', type: 'hostel', location: { lat: 31.25348, lng: 75.70089 } },
  { code: 'B41D', name: '41-D Block', type: 'other', location: { lat: 31.25197, lng: 75.699 } },
  { code: 'MESS1', name: 'Southern Central Mess', type: 'mess', location: { lat: 31.25212, lng: 75.70081 } },
  { code: 'FC1', name: 'Main Food Court', type: 'food_court', location: { lat: 31.24901, lng: 75.70168 } },
  { code: 'FC2', name: 'BH-6 Canteen', type: 'food_court', location: { lat: 31.24795, lng: 75.70409 } },
  { code: 'FC3', name: 'N.K Food Court', type: 'food_court', location: { lat: 31.24708, lng: 75.70473 } },
  { code: 'FC4', name: 'MB Food Square', type: 'food_court', location: { lat: 31.25649, lng: 75.70867 } },
  { code: 'FC5', name: 'Lovely Bake Studio', type: 'food_court', location: { lat: 31.25163, lng: 75.70195 } },
  { code: 'MALL', name: 'Uni Mall', type: 'other', location: { lat: 31.25576, lng: 75.70548 } },
  { code: 'SPC', name: 'Sports Centre', type: 'sports', location: { lat: 31.25096, lng: 75.70215 } },
  { code: 'STAD', name: 'Indoor Playground cum Stadium', type: 'sports', location: { lat: 31.25055, lng: 75.70152 } },
  { code: 'XLA', name: 'XL Arena', type: 'sports', location: { lat: 31.25013, lng: 75.70163 } },
  { code: 'MSF', name: 'Main Sports Field', type: 'sports', location: { lat: 31.25687, lng: 75.70943 } },
  { code: 'HOCK', name: 'Hockey Ground', type: 'sports', location: { lat: 31.25607, lng: 75.70979 } },
  { code: 'BBE', name: 'Basketball Court (east)', type: 'sports', location: { lat: 31.25647, lng: 75.70974 } },
  { code: 'BBS', name: 'Basketball Courts (south)', type: 'sports', location: { lat: 31.24857, lng: 75.7018 } },
  { code: 'VOL', name: 'Volleyball Court', type: 'sports', location: { lat: 31.24785, lng: 75.70164 } },
  { code: 'BASE', name: 'Baseball Ground', type: 'sports', location: { lat: 31.24775, lng: 75.70121 } },
  { code: 'CRK1', name: 'Cricket Ground (south-west)', type: 'sports', location: { lat: 31.2477, lng: 75.70048 } },
  { code: 'CRK2', name: 'Hardaspur Cricket Ground', type: 'sports', location: { lat: 31.25614, lng: 75.71087 } },
  { code: 'SUNK', name: 'Sunken Ground', type: 'sports', location: { lat: 31.25793, lng: 75.70729 } },
  { code: 'ROBO', name: 'Robo Park', type: 'park', location: { lat: 31.25357, lng: 75.70334 } },
  { code: 'BRMP', name: 'Baldev Raj Mittal Park', type: 'park', location: { lat: 31.25906, lng: 75.70729 } },
  { code: 'UHC', name: 'Uni Health Center', type: 'other', location: { lat: 31.25815, lng: 75.7068 } },
  { code: 'HOSP', name: 'Shri Baldev Raj Mittal Hospital', type: 'other', location: { lat: 31.25666, lng: 75.70701 } },
  { code: 'GATE1', name: 'Main Gate', type: 'other', location: { lat: 31.26064, lng: 75.70676 } },
  { code: 'GATE2', name: 'Law Gate', type: 'other', location: { lat: 31.2551, lng: 75.70051 } },
  { code: 'PK1', name: 'Main Gate Parking', type: 'parking', location: { lat: 31.2598, lng: 75.70609 } },
  { code: 'PK2', name: 'Main Parking', type: 'parking', location: { lat: 31.25288, lng: 75.70568 } },
  { code: 'GURU', name: 'Gurudwara Sahib', type: 'other', location: { lat: 31.25611, lng: 75.71011 } },
  { code: 'POST', name: 'Sub Post Office', type: 'other', location: { lat: 31.25192, lng: 75.70208 } },
];

// Each place is linked to whichever of these is nearest.
const OFFICES = [
  {
    name: 'Main Gate Security Office',
    blockCode: 'GATE1',
    landmark: 'At the Main Gate on the Grand Trunk Road',
    phone: '',
    opensAt: '08:00',
    closesAt: '20:00',
  },
  {
    name: 'Central Library Security Office',
    blockCode: 'LIB',
    landmark: 'Next to the Central Library',
    phone: '',
    opensAt: '09:00',
    closesAt: '17:30',
  },
];

const CATEGORIES = [
  { name: 'Phone', slug: 'phone', icon: 'phone', verificationHints: ['Lock screen wallpaper', 'Phone case colour or design', 'Cracks or scratches and where they are', 'Unlock it in front of the officer'] },
  { name: 'Laptop / Tablet', slug: 'laptop', icon: 'laptop', verificationHints: ['Stickers on the lid', 'Login screen name or wallpaper', 'Marks or dents'] },
  { name: 'Wallet / Purse', slug: 'wallet', icon: 'wallet', hidePhotos: true, verificationHints: ['Exact cash amount', 'Cards inside (bank names, not numbers)', 'Photos or notes inside'] },
  { name: 'ID card', slug: 'id-card', icon: 'id', hidePhotos: true, verificationHints: ['Name and registration number printed on it', 'Lanyard colour'] },
  { name: 'Keys', slug: 'keys', icon: 'key', verificationHints: ['Number of keys', 'Keychain design', 'What the keys open'] },
  { name: 'Bag / Backpack', slug: 'bag', icon: 'bag', verificationHints: ['Contents of the main pocket', 'Books or notebooks inside (subjects, names)', 'Damage or patches'] },
  { name: 'Water bottle', slug: 'bottle', icon: 'bottle', verificationHints: ['Stickers or name written on it', 'Dents', 'Lid type'] },
  { name: 'Earphones / Earbuds', slug: 'earphones', icon: 'headphones', verificationHints: ['Case colour and marks', 'Paired device name'] },
  { name: 'Watch / Jewellery', slug: 'jewellery', icon: 'watch', verificationHints: ['Engraving', 'Strap material and colour', 'Clasp type'] },
  { name: 'Books / Notes', slug: 'books', icon: 'book', verificationHints: ['Name written inside', 'Subject and chapter of notes'] },
  { name: 'Clothing', slug: 'clothing', icon: 'shirt', verificationHints: ['Size and brand label', 'Items in pockets', 'Stains or tears'] },
  { name: 'Charger / Cable', slug: 'charger', icon: 'plug', verificationHints: ['Wattage on the adapter', 'Marks or tape'] },
  { name: 'Other', slug: 'other', icon: 'box', verificationHints: ['A detail only the owner would know'] },
];

const DEMO_USERS = [
  { email: 'admin@demo.edu', name: 'Neha Kapoor', role: 'admin', registrationId: 'ADM-001', phone: '9000000001', department: 'Administration' },
  { email: 'officer@demo.edu', name: 'Harjeet Singh', role: 'security', registrationId: 'SEC-014', phone: '9000000002', department: 'Security', officeName: 'Central Library Security Office' },
  { email: 'student@demo.edu', name: 'Aman Verma', role: 'student', registrationId: '12215678', phone: '9000000003', department: 'Computer Science & Engineering', hostel: 'Boys Hostel 2', room: '314' },
  { email: 'owner@demo.edu', name: 'Priya Sharma', role: 'student', registrationId: '12219034', phone: '9000000004', department: 'Electronics & Communication', hostel: 'Girls Hostel 1', room: '207' },
];

function distance(a, b) {
  return Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos((a.lat * Math.PI) / 180));
}

async function run() {
  await connectDb();

  const blocksByCode = {};
  for (const b of BLOCKS) {
    blocksByCode[b.code] = await Block.findOneAndUpdate({ code: b.code }, { $set: b }, { upsert: true, returnDocument: 'after' });
  }

  const offices = [];
  for (const o of OFFICES) {
    const block = blocksByCode[o.blockCode];
    const { blockCode, ...rest } = o;
    offices.push(
      await SecurityOffice.findOneAndUpdate(
        { name: o.name },
        { $set: { ...rest, block: block._id, location: block.location } },
        { upsert: true, returnDocument: 'after' }
      )
    );
  }

  // Point every block at its closest security office
  for (const block of Object.values(blocksByCode)) {
    const nearest = offices.reduce((best, o) =>
      distance(o.location, block.location) < distance(best.location, block.location) ? o : best
    );
    await Block.updateOne({ _id: block._id }, { $set: { nearestOffice: nearest._id } });
  }

  // Remove places and offices that are no longer in the lists (hide them if items still refer to them).
  const keepCodes = BLOCKS.map((b) => b.code);
  for (const old of await Block.find({ code: { $nin: keepCodes } })) {
    const used = (await Item.exists({ foundBlock: old._id })) || (await LostReport.exists({ lostBlock: old._id })) || (await SecurityOffice.exists({ block: old._id, name: { $in: OFFICES.map((o) => o.name) } }));
    if (used) await Block.updateOne({ _id: old._id }, { $set: { active: false } });
    else await Block.deleteOne({ _id: old._id });
  }
  const keepOffices = offices.map((o) => o._id);
  for (const old of await SecurityOffice.find({ _id: { $nin: keepOffices } })) {
    const used = await Item.exists({ office: old._id });
    if (used) await SecurityOffice.updateOne({ _id: old._id }, { $set: { active: false } });
    else await SecurityOffice.deleteOne({ _id: old._id });
    // Officers of a removed office move to the nearest remaining one.
    const nearest = offices.reduce((best, o) => (distance(o.location, old.location) < distance(best.location, old.location) ? o : best));
    await User.updateMany({ office: old._id }, { $set: { office: nearest._id } });
  }

  for (const c of CATEGORIES) {
    await Category.findOneAndUpdate({ slug: c.slug }, { $set: c }, { upsert: true });
  }

  await getSettings();

  // On a real deployment the demo accounts are only created when asked for (SEED_DEMO=true).
  const withDemoUsers = process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO === 'true';
  for (const u of withDemoUsers ? DEMO_USERS : []) {
    const { officeName, ...data } = u;
    const office = officeName ? offices.find((o) => o.name === officeName)._id : null;
    await User.findOneAndUpdate({ email: u.email }, { $set: { ...data, office } }, { upsert: true });
  }

  console.log(
    `Seeded ${BLOCKS.length} blocks, ${OFFICES.length} security offices, ${CATEGORIES.length} categories, ${withDemoUsers ? DEMO_USERS.length : 0} demo users.`
  );
  await disconnectDb();
}

run().catch(async (err) => {
  console.error(err);
  await disconnectDb();
  process.exit(1);
});
