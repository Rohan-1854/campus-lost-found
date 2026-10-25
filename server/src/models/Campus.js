import mongoose from 'mongoose';

const point = {
  lat: { type: Number, required: true },
  lng: { type: Number, required: true },
};

export const BLOCK_TYPES = [
  'academic',
  'administrative',
  'hostel',
  'mess',
  'food_court',
  'park',
  'parking',
  'sports',
  'other',
];

// A building or area on campus (CSE block, Boys Hostel 3, Main parking...)
const blockSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, enum: BLOCK_TYPES, required: true },
    location: point,
    // Security office finders are guided to when they find something here
    nearestOffice: { type: mongoose.Schema.Types.ObjectId, ref: 'SecurityOffice', default: null },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
blockSchema.set('toJSON', { versionKey: false });

const securityOfficeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    block: { type: mongoose.Schema.Types.ObjectId, ref: 'Block', required: true },
    landmark: { type: String, trim: true, default: '' },
    location: point,
    phone: { type: String, trim: true, default: '' },
    // Opening hours, 24h "HH:MM"
    opensAt: { type: String, default: '09:00' },
    closesAt: { type: String, default: '17:00' },
    slotMinutes: { type: Number, default: 15, min: 5, max: 120 },
    visitorsPerSlot: { type: Number, default: 2, min: 1, max: 20 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
securityOfficeSchema.set('toJSON', { versionKey: false });

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    icon: { type: String, default: 'box' },
    // Suggested hidden-detail prompts for finders of this kind of item
    verificationHints: [{ type: String }],
    // Photos of things like ID cards and wallets show names and numbers, which would let anyone
    // claim them. For these the board shows no photo; staff still see every photo.
    hidePhotos: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
categorySchema.set('toJSON', { versionKey: false });

// Single-document settings that admins can change
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'global', unique: true },
    dropOffHours: { type: Number, default: 24 },
    unclaimedDays: { type: Number, default: 60 },
    handoverDataRetentionDays: { type: Number, default: 365 },
    appointmentDaysAhead: { type: Number, default: 7 },
  },
  { timestamps: true }
);

export const Block = mongoose.model('Block', blockSchema);
export const SecurityOffice = mongoose.model('SecurityOffice', securityOfficeSchema);
export const Category = mongoose.model('Category', categorySchema);
export const Settings = mongoose.model('Settings', settingsSchema);

export async function getSettings() {
  return (
    (await Settings.findOne({ key: 'global' })) ?? (await Settings.create({ key: 'global' }))
  );
}
