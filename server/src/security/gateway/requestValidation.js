import injectionProtection from '../protection/injectionProtection.js';
import csrfProtection from '../protection/csrfProtection.js';
import { incrementMetric } from '../monitoring/securityMetrics.js';

export function trackApiRequestMetric(req, res, next) {
  incrementMetric('totalApiRequests');
  res.on('finish', () => {
    if (res.statusCode === 401) {
      incrementMetric('authFailures');
    } else if (res.statusCode === 400) {
      incrementMetric('validationFailures');
    } else if (res.statusCode === 403 || res.statusCode === 423) {
      incrementMetric('blockedRequests');
    }
  });
  next();
}

export function requestValidationPipeline(req, res, next) {
  csrfProtection(req, res, (csrfErr) => {
    if (csrfErr) return next(csrfErr);
    return injectionProtection(req, res, next);
  });
}

export default {
  trackApiRequestMetric,
  requestValidationPipeline,
};
