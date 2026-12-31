import rateLimit from 'express-rate-limit';
import env from '../../config/env.js';
import securityConfig from '../policies/securityConfiguration.js';
import { incrementMetric } from '../monitoring/securityMetrics.js';

const skipInTest = () => env.isTest;

function buildRateLimitHandler(message) {
  return (_req, res) => {
    incrementMetric('rateLimitEvents');
    incrementMetric('blockedRequests');
    res.status(429).json({
      success: false,
      message,
      errors: null,
    });
  };
}

export const securityExportLimiter = rateLimit({
  windowMs: securityConfig.exportWindowMs,
  limit: securityConfig.maxExportsPerWindow,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTest,
  handler: buildRateLimitHandler(
    'Export limit exceeded for this 15-minute window. Please wait before requesting another export.'
  ),
});

export const securityDocumentUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTest,
  handler: buildRateLimitHandler('Too many document uploads. Please wait before trying again.'),
});

export const securityDocumentAccessLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: securityConfig.maxDocumentDownloadsPerWindow,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTest,
  handler: buildRateLimitHandler('Document access rate limit exceeded. Please wait before retrying.'),
});

export const securityMfaLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: skipInTest,
  handler: buildRateLimitHandler('Too many MFA verification attempts. Please wait 15 minutes.'),
});

export default {
  securityExportLimiter,
  securityDocumentUploadLimiter,
  securityDocumentAccessLimiter,
  securityMfaLimiter,
};
