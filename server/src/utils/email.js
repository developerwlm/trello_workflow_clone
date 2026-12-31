import nodemailer from 'nodemailer';
import env from '../config/env.js';

let cachedTransporter = null;

function getTransporter() {
  if (!env.smtp.host) {
    return null;
  }
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth:
        env.smtp.user && env.smtp.pass
          ? {
              user: env.smtp.user,
              pass: env.smtp.pass,
            }
          : undefined,
    });
  }
  return cachedTransporter;
}

export async function sendPasswordResetEmail({ to, name, resetUrl }) {
  const transporter = getTransporter();

  const subject = 'Reset your TaskBoard password';
  const text = [
    `Hi ${name || 'there'},`,
    '',
    'We received a request to reset your TaskBoard password.',
    `Reset your password using this single-use link (expires in 1 hour): ${resetUrl}`,
    '',
    'If you did not request this, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #172B4D; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h2 style="margin: 0 0 12px; color: #0C3953;">Reset your TaskBoard password</h2>
      <p style="margin: 0 0 16px; line-height: 1.5;">Hi ${escapeHtml(name || 'there')},</p>
      <p style="margin: 0 0 20px; line-height: 1.5;">We received a request to reset your TaskBoard password. Click the button below to choose a new password. This link expires in 1 hour and can only be used once.</p>
      <p style="margin: 0 0 24px;">
        <a href="${escapeHtml(resetUrl)}" style="display: inline-block; background-color: #0065FF; color: #FFFFFF; text-decoration: none; font-weight: 600; padding: 10px 18px; border-radius: 4px;">
          Reset Password
        </a>
      </p>
      <p style="margin: 0 0 8px; font-size: 13px; color: #44546F;">Or copy and paste this link into your browser:</p>
      <p style="margin: 0 0 20px; font-size: 13px; word-break: break-all; color: #0079BF;">${escapeHtml(resetUrl)}</p>
      <p style="margin: 0; font-size: 12px; color: #626F86;">If you did not request a password reset, you can safely ignore this email.</p>
    </div>
  `;

  if (!transporter) {
    if (!env.isTest && !env.isProd) {
      console.info(`[TaskBoard Dev Email] Password reset link for ${to}: ${resetUrl}`);
    } else if (env.isProd) {
      console.warn('[TaskBoard Email] SMTP_HOST is not configured; password reset email was not sent.');
    }
    return { delivered: false, mode: 'console', resetUrl };
  }

  await transporter.sendMail({
    from: env.smtp.from,
    to,
    subject,
    text,
    html,
  });

  return { delivered: true, mode: 'smtp' };
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
