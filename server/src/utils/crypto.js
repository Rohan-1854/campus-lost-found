import crypto from 'node:crypto';
import { env } from '../config/env.js';

const KEY = Buffer.from(env.encryptionKey, 'base64');

/**
 * Encrypts any JSON-serialisable value with AES-256-GCM.
 * Returns { iv, tag, data } as base64 strings, safe to store in MongoDB.
 */
export function encryptJson(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

export function decryptJson(box) {
  if (!box?.data) return null;
  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, Buffer.from(box.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(box.tag, 'base64'));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(box.data, 'base64')),
    decipher.final(),
  ]);
  return JSON.parse(plain.toString('utf8'));
}

export function randomOtp(length = 6) {
  // crypto.randomInt is uniform, unlike Math.random
  let out = '';
  for (let i = 0; i < length; i += 1) out += crypto.randomInt(0, 10);
  return out;
}
