import { HttpError } from '../utils/http.js';

/**
 * Security officers work at one office and only see the private side (hidden details,
 * finder contact, location photo, handover log) of items kept at that office.
 * The one exception: an item still on its way to security can be handed in at any desk,
 * so every desk can open it to receive it. Admins see everything.
 */
export function canAccessOffice(user, item) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  if (user.role !== 'security' || !user.office) return false;
  if (item.status === 'awaiting_dropoff') return true;
  const office = item.office?._id ?? item.office;
  return String(office) === String(user.office);
}

export function assertOfficeAccess(req, item) {
  if (!canAccessOffice(req.user, item)) throw new HttpError(403, 'This item is kept at a different security office.');
}
