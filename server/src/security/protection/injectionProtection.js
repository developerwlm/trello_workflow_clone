import { assessAndRecordSecurityEvent } from '../monitoring/threatDetection.js';
import { incrementMetric } from '../monitoring/securityMetrics.js';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function findDangerousKeys(value, prefix = '', depth = 0) {
  if (!value || typeof value !== 'object' || depth > 8) return [];
  const findings = [];

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      findings.push(...findDangerousKeys(value[i], `${prefix}[${i}]`, depth + 1));
    }
    return findings;
  }

  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || FORBIDDEN_KEYS.has(key)) {
      findings.push(prefix ? `${prefix}.${key}` : key);
    } else {
      const child = value[key];
      if (child && typeof child === 'object') {
        findings.push(...findDangerousKeys(child, prefix ? `${prefix}.${key}` : key, depth + 1));
      }
    }
  }
  return findings;
}

export function injectionProtection(req, res, next) {
  const suspicious = [
    ...findDangerousKeys(req.body, 'body'),
    ...findDangerousKeys(req.query, 'query'),
    ...findDangerousKeys(req.params, 'params'),
  ];

  if (suspicious.length > 0) {
    incrementMetric('injectionAttempts');
    incrementMetric('blockedRequests');

    assessAndRecordSecurityEvent({
      user: req.user || null,
      userId: req.user?._id || null,
      action: 'security.injection.blocked',
      resourceType: 'api_request',
      resourceId: req.originalUrl,
      outcome: 'denied',
      signals: ['NOSQL_INJECTION_ATTEMPT'],
      signalType: 'denied',
      reqContext: req.security || { ip: req.ip, requestId: req.requestId },
      details: { suspiciousKeys: suspicious.slice(0, 10) },
      incidentCategory: 'nosql_injection_attempt',
      incidentTitle: 'Blocked NoSQL/prototype pollution key injection attempt',
    }).catch(() => {});

    return res.status(400).json({
      success: false,
      message: 'Unsafe query or payload operator rejected',
      errors: null,
    });
  }

  return next();
}

export default injectionProtection;
