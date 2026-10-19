import { AuditEntry } from '../models/index.js';

/** Records an audit entry. Failures are logged, never thrown, so they don't break requests. */
export async function audit(req, action, entity, entityId = null, meta = {}) {
  try {
    await AuditEntry.create({
      actor: req?.user?._id ?? null,
      actorRole: req?.user?.role ?? 'system',
      action,
      entity,
      entityId,
      meta,
      ip: req?.ip ?? '',
    });
  } catch (err) {
    console.error('[audit] failed to record', action, err.message);
  }
}
