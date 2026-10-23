import crypto from 'node:crypto';
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

/**
 * Tamper evidence (after the blockchain chain-of-custody idea in B-CoC, Bonomi et al. 2018,
 * without a blockchain): every record stores the SHA-256 hash of its own content plus the
 * hash of the record before it. Editing or deleting any record directly in the database
 * breaks every hash after it, which verifyChain() detects.
 */
const HASH_FIELDS = ['seq', 'prevHash', 'hash'];

function canonical(value) {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  if (value instanceof mongoose.Types.ObjectId) return String(value);
  if (value?._bsontype === 'ObjectId' || value?._bsontype === 'ObjectID') return String(value);
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value).sort()) {
      if (k === '__v' || HASH_FIELDS.includes(k)) continue;
      out[k] = canonical(value[k]);
    }
    return out;
  }
  return value;
}

export function recordHash(doc, prevHash) {
  return crypto.createHash('sha256').update(`${prevHash}|${doc.seq}|${JSON.stringify(canonical(doc))}`).digest('hex');
}

const GENESIS = '0'.repeat(64);
const chainLocks = new Map();

function addHashChain(schema, modelName) {
  schema.add({
    seq: { type: Number, index: true },
    prevHash: { type: String, default: '' },
    hash: { type: String, default: '' },
  });
  schema.pre('save', async function chain() {
    if (!this.isNew) return;
    // One writer at a time per chain (the API runs as a single process).
    const prev = chainLocks.get(modelName) ?? Promise.resolve();
    let release;
    const mine = new Promise((r) => (release = r));
    chainLocks.set(modelName, prev.then(() => mine));
    await prev;
    this.$locals.releaseChain = release;
    try {
      const last = await this.constructor.findOne({ seq: { $ne: null } }).sort({ seq: -1 }).select('seq hash').lean();
      this.seq = (last?.seq ?? 0) + 1;
      this.prevHash = last?.hash ?? GENESIS;
      this.hash = recordHash(this.toObject({ depopulate: true }), this.prevHash);
    } catch (err) {
      release();
      throw err;
    }
  });
  schema.post('save', function done() {
    this.$locals.releaseChain?.();
  });
  schema.post('save', function failed(err, _doc, next) {
    this.$locals?.releaseChain?.();
    next(err);
  });
}

/** Walks a chain and reports the first record whose hash or link does not add up. */
export async function verifyChain(Model) {
  let prevHash = GENESIS;
  let count = 0;
  let expectedSeq = 1;
  const cursor = Model.collection.find({ seq: { $ne: null } }).sort({ seq: 1 });
  for await (const doc of cursor) {
    count += 1;
    if (doc.seq !== expectedSeq) {
      return { ok: false, count, brokenAt: expectedSeq, reason: `Record ${expectedSeq} is missing` };
    }
    if (doc.prevHash !== prevHash) return { ok: false, count, brokenAt: doc.seq, reason: `Record ${doc.seq} does not link to the one before it` };
    if (recordHash(doc, prevHash) !== doc.hash) return { ok: false, count, brokenAt: doc.seq, reason: `Record ${doc.seq} was changed after it was written` };
    prevHash = doc.hash;
    expectedSeq += 1;
  }
  const unchained = await Model.collection.countDocuments({ seq: null });
  return { ok: true, count, unchained, head: prevHash };
}

/** Adds older records written before hashing existed to the end of the chain, oldest first. */
export async function backfillChain(Model) {
  const pending = await Model.collection.find({ seq: null }).sort({ at: 1, _id: 1 }).toArray();
  if (!pending.length) return 0;
  const last = await Model.collection.find({ seq: { $ne: null } }).sort({ seq: -1 }).limit(1).next();
  let seq = last?.seq ?? 0;
  let prevHash = last?.hash ?? GENESIS;
  for (const doc of pending) {
    seq += 1;
    const hash = recordHash({ ...doc, seq }, prevHash);
    await Model.collection.updateOne({ _id: doc._id }, { $set: { seq, prevHash, hash } });
    prevHash = hash;
  }
  return pending.length;
}

function makeAppendOnly(schema, modelName) {
  const blocked = [
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'findOneAndReplace',
    'replaceOne',
    'deleteOne',
    'deleteMany',
    'findOneAndDelete',
  ];
  for (const op of blocked) {
    schema.pre(op, function blockChange() {
      throw new Error(`${modelName} is append-only; ${op} is not allowed`);
    });
  }
  schema.pre('save', function blockEdits() {
    if (!this.isNew) throw new Error(`${modelName} is append-only; edits are not allowed`);
  });
}

export const CUSTODY_ACTIONS = [
  'reported', // finder filed the report
  'received', // security received it from the finder
  'moved', // moved to another shelf or office
  'handed_over', // given to verified owner
  'marked_unclaimed',
  'disposed',
  'cancelled',
];

// Every step in an item's life: who had it, where, and when.
const custodyRecordSchema = new mongoose.Schema(
  {
    item: { type: ObjectId, ref: 'Item', required: true, index: true },
    action: { type: String, enum: CUSTODY_ACTIONS, required: true },
    fromUser: { type: ObjectId, ref: 'User', default: null },
    toUser: { type: ObjectId, ref: 'User', default: null },
    officer: { type: ObjectId, ref: 'User', default: null },
    office: { type: ObjectId, ref: 'SecurityOffice', default: null },
    storageSlot: { type: String, default: '' },
    note: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  },
  { timestamps: false }
);
makeAppendOnly(custodyRecordSchema, 'CustodyRecord');
addHashChain(custodyRecordSchema, 'CustodyRecord');
custodyRecordSchema.set('toJSON', { versionKey: false });
export const CustodyRecord = mongoose.model('CustodyRecord', custodyRecordSchema);

const disposalRecordSchema = new mongoose.Schema(
  {
    item: { type: ObjectId, ref: 'Item', required: true, unique: true },
    method: { type: String, enum: ['donated', 'recycled', 'destroyed', 'transferred'], required: true },
    recipient: { type: String, default: '' }, // NGO / department it went to
    approvedBy: { type: ObjectId, ref: 'User', required: true },
    note: { type: String, default: '' },
    at: { type: Date, default: Date.now },
  },
  { timestamps: false }
);
makeAppendOnly(disposalRecordSchema, 'DisposalRecord');
addHashChain(disposalRecordSchema, 'DisposalRecord');
disposalRecordSchema.set('toJSON', { versionKey: false });
export const DisposalRecord = mongoose.model('DisposalRecord', disposalRecordSchema);

// System-wide audit trail of every important action.
const auditEntrySchema = new mongoose.Schema(
  {
    actor: { type: ObjectId, ref: 'User', default: null },
    actorRole: { type: String, default: 'system' },
    action: { type: String, required: true }, // e.g. "item.received"
    entity: { type: String, required: true }, // "Item"
    entityId: { type: ObjectId, default: null },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    ip: { type: String, default: '' },
    at: { type: Date, default: Date.now, index: true },
  },
  { timestamps: false }
);
makeAppendOnly(auditEntrySchema, 'AuditEntry');
addHashChain(auditEntrySchema, 'AuditEntry');
auditEntrySchema.set('toJSON', { versionKey: false });
export const AuditEntry = mongoose.model('AuditEntry', auditEntrySchema);

// In-app notifications (the bell). Each one belongs to one person.
const notificationSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, default: 'info' }, // match, received, visit, verified, code, returned, cancelled, unclaimed, tag
    title: { type: String, required: true },
    body: { type: String, default: '' },
    link: { type: String, default: '' },
    readAt: { type: Date, default: null },
  },
  { timestamps: true }
);
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.set('toJSON', { versionKey: false });
export const Notification = mongoose.model('Notification', notificationSchema);
