import crypto from 'crypto';
import { maskIpAddress } from '../encryption/dataMasking.js';

export function extractClientIp(req) {
  const cfConnectingIp = req.headers['cf-connecting-ip'];
  if (cfConnectingIp) return String(cfConnectingIp).split(',')[0].trim();

  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded) return String(forwarded).split(',')[0].trim();

  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function attachSecurityContext(req, res, next) {
  const incomingId = req.headers['x-request-id'];
  const requestId =
    incomingId && /^[a-zA-Z0-9_-]{8,64}$/.test(String(incomingId))
      ? String(incomingId)
      : crypto.randomUUID();

  const ip = extractClientIp(req);
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 256);

  req.requestId = requestId;
  req.security = {
    requestId,
    ip,
    ipMasked: maskIpAddress(ip),
    userAgent,
    receivedAt: Date.now(),
    userId: null,
    securityRole: 'anonymous',
  };

  res.setHeader('X-Request-Id', requestId);
  next();
}

export default attachSecurityContext;
