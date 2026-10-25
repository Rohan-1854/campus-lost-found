/**
 * Item serializers. Every response that leaves the API goes through one of these,
 * built field by field from an allow-list. Private details live in a different
 * collection (PrivateDetail) and are never loaded here, so they cannot leak by accident.
 */

const mediaUrl = (p) => (p ? `/media/${p.path}` : null);

function ref(doc, fields) {
  if (!doc) return null;
  if (typeof doc !== 'object' || !('_id' in doc)) return { _id: String(doc) };
  const out = { _id: String(doc._id) };
  for (const f of fields) if (doc[f] !== undefined) out[f] = doc[f];
  return out;
}

const officeFields = ['name', 'landmark', 'location', 'opensAt', 'closesAt', 'phone'];
const blockFields = ['name', 'code', 'type', 'location'];
const categoryFields = ['name', 'slug', 'icon'];

/** What the person who reported the item sees. */
export function reporterItemView(item) {
  return {
    _id: String(item._id),
    refCode: item.refCode,
    title: item.title,
    description: item.description,
    color: item.color,
    brand: item.brand,
    category: ref(item.category, categoryFields),
    foundBlock: ref(item.foundBlock, blockFields),
    foundSpot: item.foundSpot,
    foundAt: item.foundAt,
    photos: (item.finderPhotos || []).map(mediaUrl),
    office: ref(item.office, officeFields),
    dropOffDeadline: item.dropOffDeadline,
    status: item.status,
    receivedAt: item.custody?.receivedAt ?? null,
    returnedAt: item.returnedAt,
    createdAt: item.createdAt,
  };
}

/** What the public board shows (Phase 4). Deliberately minimal. */
export function publicItemView(item) {
  // ID cards, wallets and similar: a photo would give away the very details used to verify the owner.
  const photosHidden = Boolean(item.category && typeof item.category === 'object' && item.category.hidePhotos);
  return {
    _id: String(item._id),
    refCode: item.refCode,
    title: item.title,
    description: item.description,
    color: item.color,
    brand: item.brand,
    category: ref(item.category, categoryFields),
    foundBlock: ref(item.foundBlock, ['name', 'code', 'type']),
    foundOn: item.foundAt ? new Date(item.foundAt).toISOString().slice(0, 10) : null,
    photos: photosHidden
      ? []
      : [...(item.officerPhotos || []), ...(item.finderPhotos || [])]
          .filter((p) => p.path.startsWith('public/'))
          .slice(0, 3)
          .map(mediaUrl),
    photosHidden,
    office: ref(item.office, ['name', 'landmark', 'opensAt', 'closesAt']),
    status: item.status,
  };
}

/**
 * What security officers and admins see: everything, including the location photo,
 * who found it, and (passed in separately, already decrypted) the hidden details.
 */
export function staffItemView(item, { privateDetails = null } = {}) {
  const reporter = item.reporter && typeof item.reporter === 'object' && 'email' in item.reporter ? item.reporter : null;
  return {
    ...reporterItemView(item),
    officerPhotos: (item.officerPhotos || []).map(mediaUrl),
    locationPhoto: mediaUrl(item.locationPhoto),
    reporter: reporter
      ? {
          _id: String(reporter._id),
          name: reporter.name,
          email: reporter.email,
          registrationId: reporter.registrationId,
          phone: reporter.phone,
          department: reporter.department,
        }
      : null,
    custody: {
      receivedBy: item.custody?.receivedBy?.name ?? null,
      receivedAt: item.custody?.receivedAt ?? null,
      storageSlot: item.custody?.storageSlot ?? '',
      conditionNote: item.custody?.conditionNote ?? '',
    },
    registeredTag:
      item.belonging && typeof item.belonging === 'object' && 'tagCode' in item.belonging
        ? {
            tagCode: item.belonging.tagCode,
            title: item.belonging.title,
            ownerName: item.belonging.owner?.name ?? '',
            ownerRegistrationId: item.belonging.owner?.registrationId ?? '',
          }
        : null,
    privateDetails,
  };
}
