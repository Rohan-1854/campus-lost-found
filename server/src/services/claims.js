import { Appointment, Claim, Item } from '../models/index.js';

/** Claims that still hold an appointment or are being decided. */
export const ACTIVE_CLAIM = ['scheduled', 'verified'];

/**
 * Verification challenge scoring. The officer marks each answer right or wrong.
 *  - 1 or 2 questions: every answer must be right.
 *  - 3 or more: at most one wrong answer is allowed (people misremember small things).
 * Returns { score: 0..1, passed }.
 */
export function verificationOutcome(results) {
  const total = results.length;
  if (total === 0) return { score: 0, passed: false };
  const right = results.filter((r) => r.passed).length;
  const allowedWrong = total >= 3 ? 1 : 0;
  return { score: +(right / total).toFixed(2), passed: total - right <= allowedWrong };
}

/**
 * After a claim ends without a handover, put the item back on the board
 * unless someone else still has an active claim on it.
 */
export async function releaseItemIfFree(itemId) {
  const others = await Claim.countDocuments({ item: itemId, status: { $in: ACTIVE_CLAIM } });
  if (others === 0) await Item.updateOne({ _id: itemId, status: 'claim_in_progress' }, { $set: { status: 'in_custody' } });
}

export async function endAppointment(claimId, status) {
  await Appointment.updateOne({ claim: claimId, status: 'booked' }, { $set: { status } });
}
