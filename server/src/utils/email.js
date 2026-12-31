import crypto from 'crypto';
import nodemailer from 'nodemailer';
import env from '../config/env.js';
import AppError from './AppError.js';

let cachedTransporter = null;
let cachedConfigKey = '';
let testTransporterOverride = null;

export function isEmailConfigured() {
  return Boolean(env.smtp.host || env.smtp.service);
}

export function resetEmailTransporter() {
  cachedTransporter = null;
  cachedConfigKey = '';
}

export function __setTestTransporter(transporter) {
  if (!env.isTest) {
    throw new Error('__setTestTransporter can only be used in test mode');
  }
  testTransporterOverride = transporter || null;
}

function buildConfigKey() {
  const passDigest = env.smtp.pass
    ? crypto.createHash('sha256').update(String(env.smtp.pass)).digest('hex')
    : '';
  return JSON.stringify({
    service: env.smtp.service || '',
    host: env.smtp.host || '',
    port: env.smtp.port,
    hasExplicitPort: env.smtp.hasExplicitPort,
    secure: env.smtp.secure,
    requireTls: env.smtp.requireTls,
    user: env.smtp.user || '',
    passDigest,
    connectionTimeoutMs: env.smtp.connectionTimeoutMs,
    socketTimeoutMs: env.smtp.socketTimeoutMs,
  });
}

function getTransporter() {
  if (env.isTest && testTransporterOverride) {
    return testTransporterOverride;
  }

  if (!isEmailConfigured()) {
    return null;
  }

  const nextKey = buildConfigKey();
  if (!cachedTransporter || cachedConfigKey !== nextKey) {
    const transportOptions = {
      connectionTimeout: env.smtp.connectionTimeoutMs,
      greetingTimeout: env.smtp.connectionTimeoutMs,
      socketTimeout: env.smtp.socketTimeoutMs,
      tls: {
        minVersion: 'TLSv1.2',
      },
    };

    if (env.smtp.service) {
      transportOptions.service = env.smtp.service;
    }
    if (env.smtp.host) {
      transportOptions.host = env.smtp.host;
    }
    if (!env.smtp.service || env.smtp.host || env.smtp.hasExplicitPort) {
      transportOptions.port = env.smtp.port;
      transportOptions.secure = env.smtp.secure;
    }
    if (!transportOptions.secure && env.smtp.requireTls) {
      transportOptions.requireTLS = true;
    }
    if (env.smtp.user && env.smtp.pass) {
      transportOptions.auth = {
        user: env.smtp.user,
        pass: env.smtp.pass,
      };
    }

    cachedTransporter = nodemailer.createTransport(transportOptions);
    cachedConfigKey = nextKey;
  }

  return cachedTransporter;
}

export async function verifyEmailTransport() {
  const transporter = getTransporter();
  if (!transporter) {
    if (env.isProd) {
      console.warn(
        '[TaskBoard Email] WARNING: SMTP is not configured; password reset emails cannot be delivered.'
      );
    } else if (!env.isTest) {
      console.info(
        '[TaskBoard Email] SMTP is not configured; password reset links will log to server console.'
      );
    }
    return { configured: false, verified: false };
  }

  try {
    await transporter.verify();
    const targetLabel = env.smtp.service || `${env.smtp.host}:${env.smtp.port}`;
    if (!env.isTest) {
      console.info(`[TaskBoard Email] SMTP transport verified (${targetLabel})`);
    }
    return { configured: true, verified: true };
  } catch (err) {
    if (!env.isTest) {
      console.error(
        `[TaskBoard Email] SMTP verification failed: ${err?.message || 'Unknown transport error'}`
      );
    }
    return {
      configured: true,
      verified: false,
      error: err?.message || 'SMTP verification failed',
    };
  }
}

function formatExpiryLabel(ttlMinutes = 60) {
  const mins = Number(ttlMinutes);
  if (!Number.isFinite(mins) || mins <= 0) return '1 hour';
  if (mins % 60 === 0) {
    const hours = mins / 60;
    return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  }
  return `${mins} ${mins === 1 ? 'minute' : 'minutes'}`;
}

export async function sendPasswordResetEmail({
  to,
  name,
  resetUrl,
  ttlMinutes = env.passwordResetTtlMinutes,
}) {
  const transporter = getTransporter();
  const expiryLabel = formatExpiryLabel(ttlMinutes);

  const subject = 'Reset your TaskBoard password';
  const text = [
    `Hi ${name || 'there'},`,
    '',
    'We received a request to reset your TaskBoard password.',
    `Reset your password using this single-use link (expires in ${expiryLabel}): ${resetUrl}`,
    '',
    'For your security, do not share this link with anyone.',
    'If you did not request this, you can safely ignore this email and your password will remain unchanged.',
  ].join('\n');

  const html = `
    <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #172B4D; max-width: 560px; margin: 0 auto; padding: 24px; background-color: #FFFFFF;">
      <h2 style="margin: 0 0 12px; color: #0C3953;">Reset your TaskBoard password</h2>
      <p style="margin: 0 0 16px; line-height: 1.5;">Hi ${escapeHtml(name || 'there')},</p>
      <p style="margin: 0 0 20px; line-height: 1.5;">We received a request to reset your TaskBoard password. Click the button below to choose a new password. This link expires in <strong>${escapeHtml(expiryLabel)}</strong> and can only be used once.</p>
      <p style="margin: 0 0 24px;">
        <a href="${escapeHtml(resetUrl)}" style="display: inline-block; background-color: #0065FF; color: #FFFFFF; text-decoration: none; font-weight: 600; padding: 10px 18px; border-radius: 4px;">
          Reset Password
        </a>
      </p>
      <p style="margin: 0 0 8px; font-size: 13px; color: #44546F;">Or copy and paste this link into your browser:</p>
      <p style="margin: 0 0 20px; font-size: 13px; word-break: break-all; color: #0079BF;">${escapeHtml(resetUrl)}</p>
      <p style="margin: 0; font-size: 12px; color: #626F86;">For your security, never share this link. If you did not request a password reset, you can safely ignore this email.</p>
    </div>
  `;

  if (!transporter) {
    if (env.isProd) {
      throw new AppError(
        'Password reset email service is not configured on this server.',
        503
      );
    }
    if (!env.isTest) {
      console.info(`[TaskBoard Dev Email] Password reset link for ${to}: ${resetUrl}`);
    }
    return { delivered: false, mode: 'console', resetUrl };
  }

  if (!env.smtp.from) {
    throw new AppError('SMTP_FROM sender address is not configured.', 500);
  }

  const info = await transporter.sendMail({
    from: env.smtp.from,
    ...(env.smtp.replyTo ? { replyTo: env.smtp.replyTo } : {}),
    to,
    subject,
    text,
    html,
  });

  if (
    Array.isArray(info?.rejected) &&
    info.rejected.length > 0 &&
    (!Array.isArray(info?.accepted) || info.accepted.length === 0)
  ) {
    throw new Error(`SMTP server rejected recipient: ${info.rejected.join(', ')}`);
  }

  return { delivered: true, mode: 'smtp', messageId: info?.messageId || null };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
