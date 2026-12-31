import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env first, then allow server/.env override if present
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';
const isTest = nodeEnv === 'test';

const parseOrigins = (value) =>
  (value || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

const env = {
  nodeEnv,
  isProd,
  isTest,
  port: Number(process.env.PORT) || 5000,
  mongoUri:
    process.env.MONGO_URI ||
    (isTest ? 'mongodb://127.0.0.1:27017/taskboard_test' : 'mongodb://127.0.0.1:27017/taskboard'),
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET ||
    (isProd ? '' : 'dev_only_access_secret_change_me_in_env_32chars'),
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET ||
    (isProd ? '' : 'dev_only_refresh_secret_change_me_in_env_32chars'),
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  allowedOrigins: parseOrigins(process.env.CLIENT_URL || 'http://localhost:5173'),
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleCallbackUrl:
    process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5000/api/auth/google/callback',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'TaskBoard <no-reply@taskboard.local>',
  },
};

export function validateEnv() {
  const required = [];
  if (!env.mongoUri) required.push('MONGO_URI');
  if (!env.jwtAccessSecret || env.jwtAccessSecret.length < 32) {
    required.push('JWT_ACCESS_SECRET (at least 32 characters)');
  }
  if (!env.jwtRefreshSecret || env.jwtRefreshSecret.length < 32) {
    required.push('JWT_REFRESH_SECRET (at least 32 characters)');
  }
  if (env.isProd && (!process.env.CLIENT_URL || env.allowedOrigins.length === 0)) {
    required.push('CLIENT_URL');
  }

  if (required.length > 0 && env.isProd) {
    throw new Error(`Missing or invalid required environment variables: ${required.join(', ')}`);
  }
}

export default env;
