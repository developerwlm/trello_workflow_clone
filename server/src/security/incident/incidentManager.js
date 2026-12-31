import SecurityIncident from '../../models/SecurityIncident.js';
import AppError from '../../utils/AppError.js';
import { recordSecurityAudit } from '../audit/auditLogger.js';

export async function listSecurityIncidents({ status = '', severity = '', limit = 50 } = {}) {
  const filter = {};
  if (status && ['open', 'investigating', 'contained', 'resolved', 'false_positive'].includes(status)) {
    filter.status = status;
  }
  if (severity && ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(severity)) {
    filter.severity = severity;
  }

  return SecurityIncident.find(filter)
    .populate('affectedUserId', 'name username accountStatus securityRole')
    .sort({ detectedAt: -1 })
    .limit(Math.min(Math.max(Number(limit) || 50, 1), 100))
    .lean();
}

export async function updateIncidentStatus(incidentId, { status, note = '' }, actor, reqContext = {}) {
  const allowedStatuses = ['open', 'investigating', 'contained', 'resolved', 'false_positive'];
  if (!allowedStatuses.includes(status)) {
    throw new AppError('Invalid incident status', 400);
  }

  const incident = await SecurityIncident.findOne({ incidentId });
  if (!incident) {
    throw new AppError('Security incident not found', 404);
  }

  incident.status = status;
  if (status === 'resolved' || status === 'false_positive') {
    incident.resolvedAt = new Date();
  } else {
    incident.resolvedAt = null;
  }

  incident.responseHistory.push({
    action: `status_${status}`,
    actorId: actor._id,
    actorName: actor.name,
    note: String(note || '').slice(0, 1000),
  });

  await incident.save();

  await recordSecurityAudit({
    user: actor,
    action: 'security.incident.updated',
    resourceType: 'SecurityIncident',
    resourceId: incident.incidentId,
    outcome: 'success',
    riskLevel: 'LOW',
    requestId: reqContext.requestId || '',
    ip: reqContext.ip || '',
    userAgent: reqContext.userAgent || '',
    details: { status, note: String(note || '').slice(0, 200) },
  });

  return incident;
}

export default {
  listSecurityIncidents,
  updateIncidentStatus,
};
