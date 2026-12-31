import { recordSecurityAudit } from '../audit/auditLogger.js';
import { createOrUpdateIncident } from '../incident/incidentDetection.js';
import { calculateRiskScore } from './riskScoring.js';
import { trackActorSignal } from './suspiciousActivity.js';

export async function assessAndRecordSecurityEvent({
  user = null,
  userId = null,
  userEmail = '',
  workspaceId = null,
  boardId = null,
  action,
  resourceType = 'system',
  resourceId = '',
  outcome = 'success',
  signals = [],
  signalType = '',
  reqContext = {},
  details = {},
  incidentCategory = '',
  incidentTitle = '',
}) {
  const actorKey =
    (userId ? String(userId) : user?._id?.toString()) ||
    userEmail ||
    reqContext.ip ||
    'anonymous';

  const activity = trackActorSignal(actorKey, signalType, reqContext.ip || '');
  const evaluatedSignals = [...signals];

  if (activity.newIpObserved && userId) {
    evaluatedSignals.push('NEW_IP_OBSERVED');
  }
  if (activity.exports >= 6 && signalType === 'export') {
    evaluatedSignals.push('BULK_EXPORT_SURGE');
  }
  if (activity.docDownloads >= 25 && signalType === 'doc_download') {
    evaluatedSignals.push('EXCESSIVE_DOCUMENT_DOWNLOADS');
  }

  const risk = calculateRiskScore({
    signals: evaluatedSignals,
    recentFailureCount: activity.recentFailureCount,
  });

  await recordSecurityAudit({
    user,
    userId,
    userEmail,
    workspaceId,
    boardId,
    action,
    resourceType,
    resourceId,
    outcome,
    riskScore: risk.score,
    riskLevel: risk.level,
    requestId: reqContext.requestId || '',
    ip: reqContext.ip || '',
    userAgent: reqContext.userAgent || '',
    details: {
      ...details,
      explainedSignals: risk.explainedSignals,
    },
  });

  // Never auto-open incidents from a single weak LOW signal
  if (risk.level === 'HIGH' || risk.level === 'CRITICAL') {
    await createOrUpdateIncident({
      severity: risk.level,
      category: incidentCategory || action,
      title: incidentTitle || `Elevated security risk detected (${action})`,
      description: `Explainable signals: ${risk.explainedSignals.join(', ') || action}`,
      affectedUserId: userId || user?._id || null,
      affectedResource: `${resourceType}:${resourceId || '-'}`,
      signals: risk.explainedSignals,
      riskScore: risk.score,
      ip: reqContext.ip || '',
      requestId: reqContext.requestId || '',
    });
  }

  return risk;
}

export default {
  assessAndRecordSecurityEvent,
};
