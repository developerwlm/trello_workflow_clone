import { getTrustedOrigins } from '../security/policies/securityConfiguration.js';

const corsOptions = {
  origin(origin, callback) {
    // Allow non-browser clients (curl, server-to-server, OAuth redirects without Origin header)
    if (!origin) {
      return callback(null, true);
    }

    const allowed = getTrustedOrigins();
    if (allowed.includes(origin)) {
      return callback(null, true);
    }

    const err = new Error(`Origin ${origin} is not allowed by CORS`);
    err.statusCode = 403;
    return callback(err);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  exposedHeaders: ['X-Document-Watermark', 'Content-Disposition'],
};

export default corsOptions;
