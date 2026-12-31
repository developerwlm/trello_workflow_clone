import crypto from 'crypto';
import SecurityIncident from '../../models/SecurityIncident.js';
import { maskIpAddress } from '../encryption/dataMasking.js';
import { emitSecurityAlert } from '../monitoring/securityAlerts.js';

export async function createOrUpdateIncident({
  severity = 'MEDIUM',
  category,
  title,
  description = '',
  affectedUserId = null,
  affectedResource = '',
  signals = [],
  riskScore = 0,
  ip = '',
  requestId = '',
}) {
  const maskedIp = maskIpAddress(ip);

  // Deduplicate open incident in same category for same actor within 15 minutes
  const windowStart = new Date(Date.now() - 15 * 60 * 1000);
  const dedupeFilter = {
    category,
    status: { $in: ['open', 'investigating'] },
    detectedAt: { $gte: windowStart },
  };
  if (affectedUserId) {
    dedupeFilter.affectedUserId = affectedUserId;
  } else if (maskedIp) {
    dedupeFilter.ipMasked = maskedIp;
  }

  const existing = await SecurityIncident.findOne(dedupeFilter);
  if (existing) {
    const mergedSignals = Array.from(new Set([...(existing.signals || []), ...signals]));
    existing.signals = mergedSignals;
    existing.riskScore = Math.max(existing.riskScore || 0, riskScore);
    if (severity === 'CRITICAL' || (severity === 'HIGH' && existing.severity === 'MEDIUM')) {
      existing.severity = severity;
    }
    existing.responseHistory.push({
      action: 'signal_appended',
      actorName: 'ThreatDetection',
      note: `Repeated signal detected: ${signals.join(', ') || category}`,
    });
    await existing.save();
    return existing;
  }

  const incidentId = `INC-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(3)
    .toString('hex')
    .toUpperCase()}`;

  const created = await SecurityIncident.create({
    incidentId,
    severity,
    category,
    title,
    description,
    affectedUserId: affectedUserId || null,
    affectedResource: String(affectedResource || '').slice(0, 300),
    signals,
    riskScore,
    status: 'open',
    ipMasked: maskedIp,
    requestId,
    responseHistory: [
      {
        action: 'incident_opened',
        actorName: 'ThreatDetection',
        note: `Automated risk detection triggered (${severity}, score ${riskScore})`,
      },
    ],
  });

  emitSecurityAlert({
    severity,
    category,
    title,
    description,
    incidentId: created.incidentId,
  });

  return created;
}

export default {
  createOrUpdateIncident,
};
