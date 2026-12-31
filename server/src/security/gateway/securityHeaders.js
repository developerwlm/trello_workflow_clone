import helmet from 'helmet';
import env from '../../config/env.js';
import { getTrustedOrigins } from '../policies/securityConfiguration.js';

export function buildSecurityHeadersMiddleware() {
  const apiOrigin = (() => {
    const raw = (process.env.API_PUBLIC_URL || '').trim();
    if (!raw) return '';
    try {
      return new URL(raw).origin;
    } catch {
      return '';
    }
  })();

  const connectSources = Array.from(
    new Set([
      "'self'",
      ...getTrustedOrigins(),
      'https://api.taskboard.whitelabelmedia.in',
      ...(apiOrigin ? [apiOrigin] : []),
    ])
  );

  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'https://lh3.googleusercontent.com', 'https://*.googleusercontent.com'],
        connectSrc: connectSources,
        frameSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-site' },
    hsts: env.isProd
      ? {
          maxAge: 31536000,
          includeSubDomains: true,
          preload: true,
        }
      : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    frameguard: { action: 'deny' },
    noSniff: true,
  });
}

export function extraSecurityHeaders(_req, res, next) {
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
  );
  res.removeHeader('X-Powered-By');
  next();
}

export default {
  buildSecurityHeadersMiddleware,
  extraSecurityHeaders,
};
