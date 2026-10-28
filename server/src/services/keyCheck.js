import mongoose from 'mongoose';
import { decryptJson, encryptJson } from '../utils/crypto.js';

const MARK = 'campus-lost-found key check';

// One small document holding a value sealed with ENCRYPTION_KEY. Never sent to the browser.
const KeyCheck = mongoose.models.KeyCheck ?? mongoose.model('KeyCheck', new mongoose.Schema({ _id: String, sealed: { iv: String, tag: String, data: String } }));

/**
 * Hidden details, handover records and owner snapshots are encrypted with ENCRYPTION_KEY.
 * If the key is changed or mistyped, those records can no longer be opened. This check notices
 * that at start-up so the server stops with a clear message, before anything new is written
 * with the wrong key.
 */
export async function checkEncryptionKey() {
  const doc = await KeyCheck.findById('encryption');
  if (!doc) {
    await KeyCheck.create({ _id: 'encryption', sealed: encryptJson(MARK) });
    return { ok: true, first: true };
  }
  try {
    if (decryptJson(doc.sealed) === MARK) return { ok: true, first: false };
  } catch {
    // sealed with a different key
  }
  return { ok: false };
}

export { KeyCheck };
