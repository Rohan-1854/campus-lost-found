import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const CLAIM_STATUSES = [
  'scheduled', // appointment booked, waiting for visit
  'verified', // passed the verification questions at the desk
  'rejected', // failed verification or officer decided against
  'completed', // item handed over
  'cancelled', // claimant cancelled
  'no_show', // did not come at the booked time
];

const claimSchema = new mongoose.Schema(
  {
    item: { type: ObjectId, ref: 'Item', required: true, index: true },
    claimant: { type: ObjectId, ref: 'User', required: true, index: true },
    // Claimant's own description of why it is theirs (seen by security only)
    statement: { type: String, trim: true, maxlength: 600, default: '' },
    status: { type: String, enum: CLAIM_STATUSES, default: 'scheduled', index: true },
    verification: {
      officer: { type: ObjectId, ref: 'User', default: null },
      at: { type: Date, default: null },
      // per question: did the claimant's answer match? (answers themselves are not stored)
      results: [{ question: String, passed: Boolean }],
      passed: { type: Boolean, default: null },
      note: { type: String, trim: true, default: '' },
    },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
claimSchema.set('toJSON', { versionKey: false });

export const Claim = mongoose.model('Claim', claimSchema);

const appointmentSchema = new mongoose.Schema(
  {
    claim: { type: ObjectId, ref: 'Claim', required: true, unique: true },
    office: { type: ObjectId, ref: 'SecurityOffice', required: true },
    slotStart: { type: Date, required: true },
    slotEnd: { type: Date, required: true },
    status: {
      type: String,
      enum: ['booked', 'attended', 'cancelled', 'no_show'],
      default: 'booked',
    },
  },
  { timestamps: true }
);
appointmentSchema.index({ office: 1, slotStart: 1 });
appointmentSchema.set('toJSON', { versionKey: false });

export const Appointment = mongoose.model('Appointment', appointmentSchema);

/**
 * The entry log written at the desk when an item is handed to its owner.
 * Personal details are sealed (encrypted) and only security/admin can open them.
 */
const handoverSchema = new mongoose.Schema(
  {
    item: { type: ObjectId, ref: 'Item', required: true, unique: true },
    claim: { type: ObjectId, ref: 'Claim', required: true },
    owner: { type: ObjectId, ref: 'User', required: true },
    officer: { type: ObjectId, ref: 'User', required: true },
    office: { type: ObjectId, ref: 'SecurityOffice', required: true },
    visitAt: { type: Date, required: true },
    // encrypted { name, registrationId, phone, department, hostel, room }
    ownerSnapshot: {
      type: { iv: String, tag: String, data: String },
      required: true,
      select: false,
    },
    livePhotoPath: { type: String, default: '', select: false },
    purged: { type: Boolean, default: false },
    otpConfirmed: { type: Boolean, default: false },
    purgeAfter: { type: Date, required: true },
  },
  { timestamps: true }
);
handoverSchema.set('toJSON', {
  versionKey: false,
  transform: (_doc, ret) => {
    delete ret.ownerSnapshot;
    delete ret.livePhotoPath;
    return ret;
  },
});

export const Handover = mongoose.model('Handover', handoverSchema);
