import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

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
auditEntrySchema.set('toJSON', { versionKey: false });
export const AuditEntry = mongoose.model('AuditEntry', auditEntrySchema);
