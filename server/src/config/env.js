import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { validateEncryptionSetup } from '../security/encryption/keyManagement.js';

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
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const rawClientUrl = process.env.CLIENT_URL || process.env.PUBLIC_APP_URL || 'http://localhost:5173';
const publicAppUrl = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
const allowedOrigins = Array.from(
  new Set([
    ...parseOrigins(rawClientUrl),
    ...(publicAppUrl ? [publicAppUrl] : []),
    ...(appUrl ? [appUrl] : []),
  ])
);
const primaryClientUrl = publicAppUrl || appUrl || allowedOrigins[0] || 'http://localhost:5173';

const rawResetTtl = process.env.PASSWORD_RESET_TTL_MINUTES;
const hasExplicitResetTtl = Boolean(rawResetTtl && rawResetTtl.trim());
const parsedResetTtl = hasExplicitResetTtl ? Number(rawResetTtl) : 60;
const passwordResetTtlMinutes =
  Number.isFinite(parsedResetTtl) && parsedResetTtl >= 1 && parsedResetTtl <= 1440
    ? Math.floor(parsedResetTtl)
    : 60;

const rawSmtpHost = (process.env.SMTP_HOST || '').trim();
const rawSmtpService = (process.env.SMTP_SERVICE || '').trim();
const hasExplicitSmtpPort = Boolean(process.env.SMTP_PORT && process.env.SMTP_PORT.trim());
const smtpPort = hasExplicitSmtpPort ? Number(process.env.SMTP_PORT) : 587;
const rawSmtpSecure = (process.env.SMTP_SECURE || '').trim().toLowerCase();
const smtpSecure =
  rawSmtpSecure === 'true'
    ? true
    : rawSmtpSecure === 'false'
      ? false
      : smtpPort === 465;
const rawSmtpRequireTls = (process.env.SMTP_REQUIRE_TLS || '').trim().toLowerCase();
const isLocalSmtpHost =
  rawSmtpHost === 'localhost' || rawSmtpHost === '127.0.0.1' || rawSmtpHost === '::1';
const smtpRequireTls =
  rawSmtpRequireTls === 'true'
    ? true
    : rawSmtpRequireTls === 'false'
      ? false
      : !smtpSecure && !isLocalSmtpHost;

const rawSmtpPass = process.env.SMTP_PASS || '';
const isGmailTarget =
  rawSmtpHost.toLowerCase() === 'smtp.gmail.com' ||
  rawSmtpService.toLowerCase() === 'gmail';
const smtpPass =
  isGmailTarget && /^[a-zA-Z0-9]{4}(?: [a-zA-Z0-9]{4}){3}$/.test(rawSmtpPass.trim())
    ? rawSmtpPass.replace(/\s+/g, '')
    : rawSmtpPass;

const rawPort = (process.env.PORT || '').trim();
const parsedPort = rawPort ? (/^\d+$/.test(rawPort) ? Number(rawPort) : rawPort) : 5000;

const env = {
  nodeEnv,
  isProd,
  isTest,
  port: parsedPort,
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
  passwordResetTtlMinutes,
  clientUrl: primaryClientUrl,
  allowedOrigins,
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  googleCallbackUrl:
    process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5000/api/auth/google/callback',
  smtp: {
    service: rawSmtpService,
    host: rawSmtpHost,
    port: smtpPort,
    hasExplicitPort: hasExplicitSmtpPort,
    secure: smtpSecure,
    rawSecure: rawSmtpSecure,
    requireTls: smtpRequireTls,
    user: (process.env.SMTP_USER || '').trim(),
    pass: smtpPass,
    from: (process.env.SMTP_FROM || 'TaskBoard <no-reply@taskboard.local>').trim(),
    replyTo: (process.env.SMTP_REPLY_TO || '').trim(),
    connectionTimeoutMs: Number(process.env.SMTP_CONNECTION_TIMEOUT_MS) || 10000,
    socketTimeoutMs: Number(process.env.SMTP_SOCKET_TIMEOUT_MS) || 15000,
  },
};

function isPlaceholderSecret(val) {
  const s = String(val || '').trim();
  return !s || /^<[^>]+>$/.test(s) || /^replace_with_/i.test(s);
}

export function getEnvValidationErrors() {
  const required = [];
  if (!env.mongoUri || isPlaceholderSecret(env.mongoUri)) required.push('MONGO_URI');
  if (!env.jwtAccessSecret || env.jwtAccessSecret.length < 32 || isPlaceholderSecret(env.jwtAccessSecret)) {
    required.push('JWT_ACCESS_SECRET (at least 32 characters)');
  }
  if (!env.jwtRefreshSecret || env.jwtRefreshSecret.length < 32 || isPlaceholderSecret(env.jwtRefreshSecret)) {
    required.push('JWT_REFRESH_SECRET (at least 32 characters)');
  }
  if (
    env.isProd &&
    ((!process.env.CLIENT_URL && !process.env.PUBLIC_APP_URL) || env.allowedOrigins.length === 0)
  ) {
    required.push('CLIENT_URL or PUBLIC_APP_URL');
  }
  if (
    hasExplicitResetTtl &&
    (!Number.isFinite(parsedResetTtl) || parsedResetTtl < 1 || parsedResetTtl > 1440)
  ) {
    required.push('PASSWORD_RESET_TTL_MINUTES (must be between 1 and 1440)');
  }

  const smtpErrors = [];
  const hasSmtpTarget = Boolean(env.smtp.host || env.smtp.service);
  if (hasSmtpTarget) {
    if (
      !Number.isInteger(env.smtp.port) ||
      env.smtp.port < 1 ||
      env.smtp.port > 65535
    ) {
      smtpErrors.push('SMTP_PORT (must be an integer between 1 and 65535)');
    }
    if (env.smtp.port === 465 && env.smtp.rawSecure === 'false') {
      smtpErrors.push('SMTP_SECURE (must be true when SMTP_PORT is 465)');
    }
    if (Boolean(env.smtp.user) !== Boolean(env.smtp.pass)) {
      smtpErrors.push('SMTP_USER and SMTP_PASS (both must be set together)');
    }
    if (!env.smtp.from) {
      smtpErrors.push('SMTP_FROM');
    }
  } else if (Boolean(env.smtp.user || env.smtp.pass)) {
    smtpErrors.push('SMTP_HOST or SMTP_SERVICE (required when SMTP credentials are set)');
  }

  const allErrors = [...required, ...smtpErrors];
  if (isPlaceholderSecret(process.env.DATA_ENCRYPTION_KEY) && !process.env.DATA_ENCRYPTION_KEYS) {
    if (env.isProd) {
      allErrors.push('DATA_ENCRYPTION_KEY (generate 64 hex chars with Node crypto)');
    }
  } else {
    try {
      validateEncryptionSetup();
    } catch (err) {
      allErrors.push(err.message);
    }
  }

  if (smtpErrors.length > 0 && !env.isTest) {
    console.warn(`[TaskBoard Config] Invalid SMTP configuration: ${smtpErrors.join(', ')}`);
  }

  return allErrors;
}

export function validateEnv() {
  const allErrors = getEnvValidationErrors();
  if (allErrors.length > 0 && env.isProd) {
    throw new Error(`Missing or invalid required environment variables: ${allErrors.join(', ')}`);
  }
}

export default env;
