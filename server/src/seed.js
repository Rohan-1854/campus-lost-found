/**
 * Seeds reference data: campus blocks, security offices, categories, settings and demo accounts.
 * Safe to re-run: existing records (matched by code/name/email) are updated, not duplicated.
 *
 * The blocks below are a representative starting set with placeholder map positions.
 * Replace names and coordinates with your real campus layout (or edit them from the admin panel).
 *
 *   npm run seed
 */
import { connectDb, disconnectDb } from './db.js';
import { Block, Category, SecurityOffice, User, getSettings } from './models/index.js';

// Placeholder campus centre; adjust to your campus.
const C = { lat: 31.2536, lng: 75.7037 };
const at = (dLat, dLng) => ({ lat: +(C.lat + dLat).toFixed(6), lng: +(C.lng + dLng).toFixed(6) });

const BLOCKS = [
  { code: 'ADM', name: 'Administrative Block', type: 'administrative', location: at(0.0, 0.0) },
  { code: 'GATE', name: 'Main Gate', type: 'other', location: at(-0.0065, -0.004) },
  { code: 'CSE', name: 'CSE Block', type: 'academic', location: at(0.0021, 0.0018) },
  { code: 'ECE', name: 'ECE Block', type: 'academic', location: at(0.0026, 0.0031) },
  { code: 'LAW', name: 'Law Block', type: 'academic', location: at(-0.0012, 0.0029) },
  { code: 'MGT', name: 'Management Block', type: 'academic', location: at(-0.0019, 0.0011) },
  { code: 'LIB', name: 'Central Library', type: 'academic', location: at(0.0008, -0.0016) },
  { code: 'AUD', name: 'Auditorium', type: 'other', location: at(-0.0005, -0.0028) },
  { code: 'BH1', name: 'Boys Hostel 1', type: 'hostel', location: at(0.0052, -0.0021) },
  { code: 'BH2', name: 'Boys Hostel 2', type: 'hostel', location: at(0.0058, -0.0008) },
  { code: 'BH3', name: 'Boys Hostel 3', type: 'hostel', location: at(0.0063, 0.0006) },
  { code: 'GH1', name: 'Girls Hostel 1', type: 'hostel', location: at(-0.0049, 0.0042) },
  { code: 'GH2', name: 'Girls Hostel 2', type: 'hostel', location: at(-0.0056, 0.0053) },
  { code: 'MESS-B', name: 'Boys Mess', type: 'mess', location: at(0.0047, 0.0002) },
  { code: 'MESS-G', name: 'Girls Mess', type: 'mess', location: at(-0.0042, 0.0056) },
  { code: 'FC1', name: 'Food Court 1', type: 'food_court', location: at(0.0011, 0.0039) },
  { code: 'FC2', name: 'Food Court 2', type: 'food_court', location: at(-0.0026, -0.0012) },
  { code: 'PARK-C', name: 'Central Park', type: 'park', location: at(-0.0004, 0.0016) },
  { code: 'PARK-L', name: 'Lake Garden', type: 'park', location: at(0.0034, -0.0035) },
  { code: 'PKG-M', name: 'Main Parking', type: 'parking', location: at(-0.0058, -0.0031) },
  { code: 'PKG-H', name: 'Hostel Parking', type: 'parking', location: at(0.0068, -0.0026) },
  { code: 'SPT', name: 'Sports Complex', type: 'sports', location: at(0.0039, 0.0047) },
];

const OFFICES = [
  {
    name: 'Main Gate Security Office',
    blockCode: 'GATE',
    landmark: 'Right side of the main gate, next to the visitor desk',
    phone: '+91 00000 00001',
    opensAt: '08:00',
    closesAt: '20:00',
  },
  {
    name: 'Academic Zone Security Desk',
    blockCode: 'ADM',
    landmark: 'Ground floor, Administrative Block, room G-04',
    phone: '+91 00000 00002',
    opensAt: '09:00',
    closesAt: '17:30',
  },
  {
    name: 'Boys Hostel Security Office',
    blockCode: 'BH2',
    landmark: 'Entrance lobby of Boys Hostel 2',
    phone: '+91 00000 00003',
    opensAt: '08:00',
    closesAt: '21:00',
  },
  {
    name: 'Girls Hostel Security Office',
    blockCode: 'GH1',
    landmark: 'Reception of Girls Hostel 1',
    phone: '+91 00000 00004',
    opensAt: '08:00',
    closesAt: '21:00',
  },
];

const CATEGORIES = [
  { name: 'Phone', slug: 'phone', icon: 'phone', verificationHints: ['Lock screen wallpaper', 'Phone case colour or design', 'Cracks or scratches and where they are', 'Unlock it in front of the officer'] },
  { name: 'Laptop / Tablet', slug: 'laptop', icon: 'laptop', verificationHints: ['Stickers on the lid', 'Login screen name or wallpaper', 'Marks or dents'] },
  { name: 'Wallet / Purse', slug: 'wallet', icon: 'wallet', verificationHints: ['Exact cash amount', 'Cards inside (bank names, not numbers)', 'Photos or notes inside'] },
  { name: 'ID card', slug: 'id-card', icon: 'id', verificationHints: ['Name and registration number printed on it', 'Lanyard colour'] },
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
  { email: 'officer@demo.edu', name: 'Harjeet Singh', role: 'security', registrationId: 'SEC-014', phone: '9000000002', department: 'Security', officeName: 'Academic Zone Security Desk' },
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
