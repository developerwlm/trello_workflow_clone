import { assessAndRecordSecurityEvent } from '../monitoring/threatDetection.js';

const exportTracker = new Map();

export async function authorizeAndAuditExport({
  user,
  exportType,
  resourceType,
  resourceId,
  workspaceId = null,
  recordCount = 0,
  reqContext = {},
}) {
  const uid = user._id.toString();
  const now = Date.now();
  const bucket = exportTracker.get(uid);
  let countInWindow = 1;
  if (bucket && now - bucket.start < 15 * 60 * 1000) {
    countInWindow = bucket.count + 1;
    bucket.count = countInWindow;
  } else {
    exportTracker.set(uid, { start: now, count: 1 });
  }

  const signals = [];
  if (countInWindow >= 6) {
    signals.push('BULK_EXPORT_SURGE');
  }

  await assessAndRecordSecurityEvent({
    user,
    userId: user._id,
    workspaceId,
    action: `data.export.${exportType}`,
    resourceType,
    resourceId: String(resourceId || uid),
    outcome: 'success',
    signals,
    signalType: 'export',
    reqContext,
    details: { exportType, recordCount, exportsInWindow: countInWindow },
    incidentCategory: 'bulk_export_surge',
    incidentTitle: `High-volume data export surge detected for ${user.username || user._id}`,
  });
}

export default {
  authorizeAndAuditExport,
};
