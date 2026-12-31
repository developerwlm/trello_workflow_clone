import crypto from 'crypto';
import SecurityAuditLog from '../../models/SecurityAuditLog.js';
import { getAuditHmacKey } from '../encryption/keyManagement.js';

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export function computeAuditEntryHash({
  prevHash,
  eventId,
  timestamp,
  userId,
  action,
  resourceType,
  resourceId,
  outcome,
  riskScore,
}) {
  const key = getAuditHmacKey();
  const tsIso = timestamp instanceof Date ? timestamp.toISOString() : new Date(timestamp).toISOString();
  const payload = [
    prevHash || GENESIS_AUDIT_HASH,
    eventId || '',
    tsIso,
    userId ? String(userId) : '',
    action || '',
    resourceType || '',
    resourceId || '',
    outcome || '',
    String(riskScore ?? 0),
  ].join('|');

  return crypto.createHmac('sha256', key).update(payload, 'utf8').digest('hex');
}

export async function verifyAuditLogChain({ limit = 500 } = {}) {
  const entries = await SecurityAuditLog.find({})
    .sort({ timestamp: 1, _id: 1 })
    .limit(limit)
    .lean();

  let expectedPrevHash = GENESIS_AUDIT_HASH;
  let brokenCount = 0;
  const brokenEvents = [];

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (i > 0 && entry.prevHash !== expectedPrevHash) {
      brokenCount += 1;
      brokenEvents.push({
        eventId: entry.eventId,
        reason: 'prevHash mismatch (possible deletion or reordering)',
      });
    } else if (i === 0 && entry.prevHash !== GENESIS_AUDIT_HASH && entries.length <= limit) {
      // Only check genesis when starting from full history beginning
      const earlierExists = await SecurityAuditLog.exists({
        _id: { $lt: entry._id },
      });
      if (!earlierExists && entry.prevHash !== GENESIS_AUDIT_HASH) {
        brokenCount += 1;
        brokenEvents.push({
          eventId: entry.eventId,
          reason: 'Genesis prevHash mismatch',
        });
      }
    }

    const recomputed = computeAuditEntryHash({
      prevHash: entry.prevHash,
      eventId: entry.eventId,
      timestamp: entry.timestamp,
      userId: entry.userId,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      outcome: entry.outcome,
      riskScore: entry.riskScore,
    });

    if (recomputed !== entry.entryHash) {
      brokenCount += 1;
      brokenEvents.push({
        eventId: entry.eventId,
        reason: 'entryHash mismatch (record contents tampered)',
      });
    }

    expectedPrevHash = entry.entryHash;
  }

  return {
    verified: brokenCount === 0,
    checkedCount: entries.length,
    brokenCount,
    brokenEvents: brokenEvents.slice(0, 20),
    verifiedAt: new Date().toISOString(),
  };
}

export default {
  GENESIS_AUDIT_HASH,
  computeAuditEntryHash,
  verifyAuditLogChain,
};
