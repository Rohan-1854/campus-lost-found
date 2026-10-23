import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const ITEM_STATUSES = [
  'awaiting_dropoff', // finder reported it, still carrying it to security
  'in_custody', // security has it in storage, visible on the board
  'claim_in_progress', // an owner has an appointment / is being verified
  'returned', // handed over to a verified owner
  'unclaimed', // passed the unclaimed period, waiting for disposal decision
  'disposed', // donated / destroyed / transferred, with a disposal record
  'cancelled', // report withdrawn before drop-off
];

const photoSchema = new mongoose.Schema(
  {
    path: { type: String, required: true }, // relative path inside the upload dir
    width: Number,
    height: Number,
    takenBy: { type: String, enum: ['finder', 'officer'], required: true },
  },
  { _id: false }
);

const counterSchema = new mongoose.Schema({ _id: String, seq: { type: Number, default: 0 } });
export const Counter = mongoose.model('Counter', counterSchema);

export async function nextRefCode(prefix = 'LF') {
  const now = new Date();
  const period = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const counter = await Counter.findOneAndUpdate(
    { _id: `${prefix}-${period}` },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true }
  );
  return `${prefix}-${period}-${String(counter.seq).padStart(4, '0')}`;
}

// A found item. Everything identifying lives in PrivateDetail, never here.
const itemSchema = new mongoose.Schema(
  {
    refCode: { type: String, required: true, unique: true },
    category: { type: ObjectId, ref: 'Category', required: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    // Public description: general look only, no identifying details
    description: { type: String, trim: true, maxlength: 500, default: '' },
    color: { type: String, trim: true, default: '' },
    brand: { type: String, trim: true, default: '' },

    foundBlock: { type: ObjectId, ref: 'Block', required: true },
    foundSpot: { type: String, trim: true, maxlength: 120, default: '' }, // "2nd floor, near lift"
    foundAt: { type: Date, required: true },

    finderPhotos: [photoSchema],
    locationPhoto: { type: photoSchema, default: null },
    officerPhotos: [photoSchema],

    reporter: { type: ObjectId, ref: 'User', required: true },
    // Set when the finder scanned a registered QR sticker on the item.
    belonging: { type: ObjectId, ref: 'Belonging', default: null },
    office: { type: ObjectId, ref: 'SecurityOffice', required: true },
    dropOffDeadline: { type: Date, required: true },

    status: { type: String, enum: ITEM_STATUSES, default: 'awaiting_dropoff', index: true },
    custody: {
      receivedBy: { type: ObjectId, ref: 'User', default: null },
      receivedAt: { type: Date, default: null },
      storageSlot: { type: String, trim: true, default: '' }, // "Shelf B / Bin 12"
      conditionNote: { type: String, trim: true, default: '' },
    },
    detectedColor: { type: String, default: '' }, // dominant colour read from the photos
    returnedAt: { type: Date, default: null },
    unclaimedAt: { type: Date, default: null },
    // An officer can keep an item on the board longer than the unclaimed period
    holdUntil: { type: Date, default: null },
    disposedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

itemSchema.index({ status: 1, createdAt: -1 });
itemSchema.index({ foundBlock: 1, foundAt: -1 });
itemSchema.set('toJSON', { versionKey: false });

export const Item = mongoose.model('Item', itemSchema);

/**
 * Hidden identifying details for a found item, written by the finder and the officer.
 * Stored encrypted, in its own collection, so no query on Item can ever return it.
 */
const privateDetailSchema = new mongoose.Schema(
  {
    item: { type: ObjectId, ref: 'Item', required: true, unique: true },
    // encrypted { hiddenDetails: string, questions: [{ question, answer }] }
    sealed: {
      type: { iv: String, tag: String, data: String },
      required: true,
      select: false,
    },
    updatedBy: { type: ObjectId, ref: 'User' },
  },
  { timestamps: true }
);
privateDetailSchema.set('toJSON', {
  versionKey: false,
  transform: (_doc, ret) => {
    delete ret.sealed;
    return ret;
  },
});

export const PrivateDetail = mongoose.model('PrivateDetail', privateDetailSchema);

// What an owner says they lost; used for automatic matching.
const lostReportSchema = new mongoose.Schema(
  {
    owner: { type: ObjectId, ref: 'User', required: true, index: true },
    category: { type: ObjectId, ref: 'Category', required: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    color: { type: String, trim: true, default: '' },
    brand: { type: String, trim: true, default: '' },
    lostBlock: { type: ObjectId, ref: 'Block', default: null },
    lostSpot: { type: String, trim: true, maxlength: 120, default: '' },
    lostFrom: { type: Date, required: true },
    lostTo: { type: Date, required: true },
    // Owner's own photos of the item (optional, private to owner and staff)
    photos: [{ path: String, width: Number, height: Number, _id: false }],
    // CLIP embedding of the written description, for matching against found-item photos
    textClip: { type: [Number], default: undefined, select: false },
    textClipModel: { type: String, default: null },
    lastMatchedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['open', 'matched', 'recovered', 'closed'],
      default: 'open',
      index: true,
    },
  },
  { timestamps: true }
);
lostReportSchema.set('toJSON', { versionKey: false });

export const LostReport = mongoose.model('LostReport', lostReportSchema);

const matchSuggestionSchema = new mongoose.Schema(
  {
    lostReport: { type: ObjectId, ref: 'LostReport', required: true },
    item: { type: ObjectId, ref: 'Item', required: true },
    score: { type: Number, required: true },
    reasons: [{ type: String }],
    status: {
      type: String,
      enum: ['suggested', 'dismissed', 'claimed'],
      default: 'suggested',
    },
  },
  { timestamps: true }
);
matchSuggestionSchema.index({ lostReport: 1, item: 1 }, { unique: true });
matchSuggestionSchema.set('toJSON', { versionKey: false });

export const MatchSuggestion = mongoose.model('MatchSuggestion', matchSuggestionSchema);

/** Image features for one photo of a found item or a lost report (see services/vision.js). */
const visionFeatureSchema = new mongoose.Schema(
  {
    item: { type: ObjectId, ref: 'Item', default: null, index: true },
    lostReport: { type: ObjectId, ref: 'LostReport', default: null, index: true },
    path: { type: String, required: true },
    histogram: { type: [Number], default: undefined },
    dominantColor: { type: String, default: null },
    dhash: { type: String, default: null },
    clip: { type: [Number], default: undefined },
    clipModel: { type: String, default: null },
  },
  { timestamps: true }
);
export const VisionFeature = mongoose.model('VisionFeature', visionFeatureSchema);

/**
 * A belonging the owner registered in advance, with a QR sticker to put on it
 * (personalised item registration with QR codes, after Sinha et al. 2024).
 * Whoever finds it scans the sticker: the report is pre-filled and the owner is told at once.
 */
const belongingSchema = new mongoose.Schema(
  {
    owner: { type: ObjectId, ref: 'User', required: true, index: true },
    tagCode: { type: String, required: true, unique: true }, // e.g. T7K3M9QX
    category: { type: ObjectId, ref: 'Category', required: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    color: { type: String, trim: true, default: '' },
    brand: { type: String, trim: true, default: '' },
    description: { type: String, trim: true, maxlength: 300, default: '' },
    status: { type: String, enum: ['active', 'lost', 'archived'], default: 'active', index: true },
    lostReport: { type: ObjectId, ref: 'LostReport', default: null },
    lastFoundItem: { type: ObjectId, ref: 'Item', default: null },
    lastFoundAt: { type: Date, default: null },
  },
  { timestamps: true }
);
belongingSchema.set('toJSON', { versionKey: false });
export const Belonging = mongoose.model('Belonging', belongingSchema);
