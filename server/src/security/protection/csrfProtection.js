import env from '../../config/env.js';
import { getTrustedOrigins } from '../policies/securityConfiguration.js';
import { assessAndRecordSecurityEvent } from '../monitoring/threatDetection.js';
import { incrementMetric } from '../monitoring/securityMetrics.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function extractOrigin(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  try {
    return new URL(rawUrl).origin;
  } catch {
    return '';
  }
}

export function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const originHeader = req.headers.origin ? String(req.headers.origin).trim() : '';
  const refererOrigin = extractOrigin(req.headers.referer);
  const fetchSite = req.headers['sec-fetch-site']
    ? String(req.headers['sec-fetch-site']).toLowerCase()
    : '';

  const hasAuthCookie = Boolean(req.cookies?.tb_access_token || req.cookies?.tb_refresh_token);
  const hasBearerHeader = Boolean(
    req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
  );

  // Explicit cross-site Fetch Metadata is always rejected for cookie-authenticated mutations
  if (fetchSite === 'cross-site' && hasAuthCookie && !hasBearerHeader) {
    incrementMetric('csrfBlocks');
    incrementMetric('blockedRequests');

    assessAndRecordSecurityEvent({
      userId: req.user?._id || null,
      action: 'security.csrf.blocked',
      resourceType: 'api_request',
      resourceId: req.originalUrl,
      outcome: 'denied',
      signals: ['CSRF_ORIGIN_MISMATCH'],
      signalType: 'denied',
      reqContext: req.security || { ip: req.ip },
      details: { fetchSite, method: req.method },
      incidentCategory: 'csrf_attempt',
      incidentTitle: 'Blocked cross-site state-changing request via Sec-Fetch-Site',
    }).catch(() => {});

    return res.status(403).json({
      success: false,
      message: 'Cross-site request blocked by CSRF policy',
      errors: null,
    });
  }

  const sourceOrigin = originHeader || refererOrigin;
  if (sourceOrigin) {
    const trusted = new Set(getTrustedOrigins());
    if (!env.isProd) {
      trusted.add(`http://localhost:${env.port}`);
      trusted.add(`http://127.0.0.1:${env.port}`);
      trusted.add('http://localhost:5173');
      trusted.add('http://127.0.0.1:5173');
    }

    if (!trusted.has(sourceOrigin)) {
      incrementMetric('csrfBlocks');
      incrementMetric('blockedRequests');

      assessAndRecordSecurityEvent({
        userId: req.user?._id || null,
        action: 'security.csrf.origin_blocked',
        resourceType: 'api_request',
        resourceId: req.originalUrl,
        outcome: 'denied',
        signals: ['CSRF_ORIGIN_MISMATCH'],
        signalType: 'denied',
        reqContext: req.security || { ip: req.ip },
        details: { sourceOrigin, method: req.method },
        incidentCategory: 'csrf_attempt',
        incidentTitle: 'Blocked state-changing request from untrusted origin',
      }).catch(() => {});

      return res.status(403).json({
        success: false,
        message: 'Origin not allowed by CSRF protection',
        errors: null,
      });
    }
  }

  return next();
}

export default csrfProtection;
