import crypto from 'crypto';
import env from '../../config/env.js';
import SecurityAuditLog from '../../models/SecurityAuditLog.js';
import { maskEmail, maskIpAddress, redactSensitiveObject } from '../encryption/dataMasking.js';
import { computeAuditEntryHash, GENESIS_AUDIT_HASH } from './auditIntegrity.js';

let auditWriteQueue = Promise.resolve();

export function recordSecurityAudit({
  user = null,
  userId = null,
  userEmail = '',
  role = '',
  workspaceId = null,
  boardId = null,
  action,
  resourceType = 'system',
  resourceId = '',
  outcome = 'success',
  riskScore = 0,
  riskLevel = 'LOW',
  requestId = '',
  ip = '',
  userAgent = '',
  details = {},
}) {
  const work = auditWriteQueue.then(async () => {
    try {
      const latest = await SecurityAuditLog.findOne({})
        .sort({ timestamp: -1, _id: -1 })
        .select('entryHash')
        .lean();

      const prevHash = latest?.entryHash || GENESIS_AUDIT_HASH;
      const eventId = `evt_${crypto.randomUUID()}`;
      const timestamp = new Date();
      const resolvedUserId = userId || user?._id || null;
      const resolvedEmail = userEmail || user?.email || '';
      const resolvedRole = role || user?.securityRole || (resolvedUserId ? 'user' : 'anonymous');

      const entryHash = computeAuditEntryHash({
        prevHash,
        eventId,
        timestamp,
        userId: resolvedUserId,
        action,
        resourceType,
        resourceId: resourceId ? String(resourceId) : '',
        outcome,
        riskScore,
      });

      const doc = await SecurityAuditLog.create({
        eventId,
        timestamp,
        userId: resolvedUserId,
        userEmailMasked: maskEmail(resolvedEmail),
        role: resolvedRole,
        workspaceId: workspaceId || null,
        boardId: boardId || null,
        action,
        resourceType,
        resourceId: resourceId ? String(resourceId) : '',
        outcome,
        riskScore,
        riskLevel,
        requestId,
        ipMasked: maskIpAddress(ip),
        userAgent: String(userAgent || '').slice(0, 256),
        details: redactSensitiveObject(details || {}),
        prevHash,
        entryHash,
      });

      return doc;
    } catch (err) {
      if (!env.isTest) {
        console.error('[TaskBoard SecurityAudit] Failed to persist audit entry:', err?.message || err);
      }
      return null;
    }
  });

  auditWriteQueue = work.catch(() => null);
  return work;
}

export default {
  recordSecurityAudit,
};
