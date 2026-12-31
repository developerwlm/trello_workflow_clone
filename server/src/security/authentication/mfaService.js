import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import env from '../../config/env.js';
import AppError from '../../utils/AppError.js';
import { hashToken } from '../../utils/tokens.js';
import { decryptSensitiveField, encryptSensitiveField } from '../encryption/fieldEncryption.js';
import securityConfig from '../policies/securityConfiguration.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function encodeBase32(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i += 1) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(base32Str) {
  const cleaned = String(base32Str || '')
    .toUpperCase()
    .replace(/=+$/g, '')
    .replace(/[^A-Z2-7]/g, '');

  let bits = 0;
  let value = 0;
  const bytes = [];

  for (let i = 0; i < cleaned.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secretBase32, counter) {
  const key = decodeBase32(secretBase32);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const otp = binary % 1000000;
  return String(otp).padStart(6, '0');
}

export function verifyTotpCode(secretBase32, code, windowSteps = 1) {
  const normalized = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  for (let delta = -windowSteps; delta <= windowSteps; delta += 1) {
    const expected = generateTotpCode(secretBase32, currentStep + delta);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(normalized))) {
      return true;
    }
  }
  return false;
}

export function createMfaEnrollmentSecret(user) {
  const secretBase32 = encodeBase32(crypto.randomBytes(20));
  const encryptedSecret = encryptSensitiveField(secretBase32, `mfa:${user._id.toString()}`);
  const label = encodeURIComponent(`TaskBoard:${user.email}`);
  const issuer = encodeURIComponent(securityConfig.mfaIssuer);
  const otpauthUrl = `otpauth://totp/${label}?secret=${secretBase32}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;

  return {
    secretBase32,
    encryptedSecret,
    otpauthUrl,
  };
}

export function generateRecoveryCodes(count = securityConfig.mfaRecoveryCodeCount) {
  const plainCodes = [];
  const codeHashes = [];

  for (let i = 0; i < count; i += 1) {
    const raw = `${crypto.randomBytes(3).toString('hex')}-${crypto
      .randomBytes(3)
      .toString('hex')}`.toUpperCase();
    plainCodes.push(raw);
    codeHashes.push(hashToken(raw));
  }

  return { plainCodes, codeHashes };
}

export function decryptUserMfaSecret(user) {
  const enc = user?.mfa?.secretEncrypted;
  if (!enc) return '';
  return decryptSensitiveField(enc, `mfa:${user._id.toString()}`);
}

export function verifyUserMfaOrRecovery(user, codeInput) {
  const code = String(codeInput || '').trim();
  if (!code) return { valid: false, usedRecovery: false };

  const secret = decryptUserMfaSecret(user);
  if (secret && verifyTotpCode(secret, code, 1)) {
    return { valid: true, usedRecovery: false };
  }

  const normalizedRecovery = code.toUpperCase();
  const incomingHash = hashToken(normalizedRecovery);
  const hashes = user?.mfa?.recoveryCodeHashes || [];
  const matchIdx = hashes.findIndex((h) => h === incomingHash);

  if (matchIdx !== -1) {
    user.mfa.recoveryCodeHashes = hashes.filter((_, idx) => idx !== matchIdx);
    return { valid: true, usedRecovery: true };
  }

  return { valid: false, usedRecovery: false };
}

export function signMfaChallengeToken(user) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      tv: user.tokenVersion ?? 0,
      type: 'mfa_challenge',
    },
    env.jwtAccessSecret,
    { expiresIn: '5m' }
  );
}

export function verifyMfaChallengeToken(token) {
  try {
    const payload = jwt.verify(token, env.jwtAccessSecret);
    if (payload?.type !== 'mfa_challenge' || !payload?.sub) {
      throw new AppError('Invalid MFA challenge token', 401);
    }
    return payload;
  } catch {
    throw new AppError('MFA verification session expired. Please log in again.', 401);
  }
}

export default {
  generateTotpCode,
  verifyTotpCode,
  createMfaEnrollmentSecret,
  generateRecoveryCodes,
  decryptUserMfaSecret,
  verifyUserMfaOrRecovery,
  signMfaChallengeToken,
  verifyMfaChallengeToken,
};
