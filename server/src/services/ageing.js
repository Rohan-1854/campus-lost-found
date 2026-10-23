import { CustodyRecord, Item, User, getSettings } from '../models/index.js';
import { sendMail } from './mail.js';
import { notifyOffice, publishChange } from './live.js';

const DAY = 24 * 3600 * 1000;

/**
 * Items that have sat in storage longer than the unclaimed period (and aren't on hold)
 * leave the board and go to the disposal queue. Officers of each office get one summary email.
 */
export async function markUnclaimed(now = new Date()) {
  const { unclaimedDays } = await getSettings();
  const cutoff = new Date(now.getTime() - unclaimedDays * DAY);
  const due = await Item.find({
    status: 'in_custody',
    'custody.receivedAt': { $lte: cutoff },
    $or: [{ holdUntil: null }, { holdUntil: { $lte: now } }],
  }).select('title refCode office custody');

  const byOffice = new Map();
  for (const item of due) {
    const r = await Item.updateOne({ _id: item._id, status: 'in_custody' }, { $set: { status: 'unclaimed', unclaimedAt: now } });
    if (r.modifiedCount !== 1) continue;
    await CustodyRecord.create({
      item: item._id,
      action: 'marked_unclaimed',
      office: item.office,
      storageSlot: item.custody?.storageSlot ?? '',
      note: `Not collected within ${unclaimedDays} days`,
    });
    const key = String(item.office);
    if (!byOffice.has(key)) byOffice.set(key, []);
    byOffice.get(key).push(item);
  }

  for (const [office, items] of byOffice) {
    notifyOffice(office, {
      kind: 'unclaimed',
      title: `${items.length} item${items.length > 1 ? 's' : ''} moved to the disposal queue`,
      body: 'Not collected within the unclaimed period. Dispose with a record or keep them longer.',
      link: '/desk/disposal',
    });
    const officers = await User.find({ role: 'security', office, isActive: true }).select('email');
    const list = items.map((i) => `- ${i.title} (${i.refCode}), ${i.custody?.storageSlot ?? ''}`).join('\n');
    for (const o of officers) {
      sendMail({
        to: o.email,
        subject: `${items.length} item${items.length > 1 ? 's' : ''} moved to the disposal queue`,
        text: `These items were not collected within ${unclaimedDays} days and have left the found-items board:\n${list}\n\nReview them in the disposal queue: dispose with a record, or keep them on the board longer.`,
      }).catch(() => {});
    }
  }
  if (due.length) publishChange('items', 'claims');
  return due.length;
}
