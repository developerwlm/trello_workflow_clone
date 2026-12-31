import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import securityConfig from '../policies/securityConfiguration.js';

const SCRYPT_PREFIX = '$scrypt$';

function scryptAsync(password, saltBuffer, keylen, options) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, saltBuffer, keylen, options, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password) {
  const { N, r, p, keylen } = securityConfig.scryptParams;
  const salt = crypto.randomBytes(16);
  const derived = await scryptAsync(String(password), salt, keylen, {
    N,
    r,
    p,
    maxmem: 64 * 1024 * 1024,
  });

  return `${SCRYPT_PREFIX}N=${N},r=${r},p=${p}$${salt.toString('base64')}$${derived.toString('base64')}`;
}

export function isLegacyBcryptHash(storedHash) {
  return typeof storedHash === 'string' && /^\$2[aby]\$/.test(storedHash);
}

export async function verifyPassword(password, storedHash) {
  if (!password || !storedHash) {
    return { valid: false, needsRehash: false };
  }

  if (isLegacyBcryptHash(storedHash)) {
    const valid = await bcrypt.compare(String(password), storedHash);
    return { valid, needsRehash: valid };
  }

  if (!String(storedHash).startsWith(SCRYPT_PREFIX)) {
    return { valid: false, needsRehash: false };
  }

  const parts = String(storedHash).split('$');
  // ['', 'scrypt', 'N=...,r=...,p=...', '<saltB64>', '<hashB64>']
  if (parts.length !== 5) {
    return { valid: false, needsRehash: false };
  }

  const params = {};
  for (const kv of parts[2].split(',')) {
    const [k, v] = kv.split('=');
    params[k] = Number(v);
  }

  const N = Number.isFinite(params.N) ? params.N : securityConfig.scryptParams.N;
  const r = Number.isFinite(params.r) ? params.r : securityConfig.scryptParams.r;
  const p = Number.isFinite(params.p) ? params.p : securityConfig.scryptParams.p;
  const salt = Buffer.from(parts[3], 'base64');
  const expected = Buffer.from(parts[4], 'base64');

  const derived = await scryptAsync(String(password), salt, expected.length, {
    N,
    r,
    p,
    maxmem: 64 * 1024 * 1024,
  });

  if (derived.length !== expected.length) {
    return { valid: false, needsRehash: false };
  }

  const valid = crypto.timingSafeEqual(derived, expected);
  const currentParams = securityConfig.scryptParams;
  const needsRehash = valid && (N < currentParams.N || r < currentParams.r);

  return { valid, needsRehash };
}

export default {
  hashPassword,
  verifyPassword,
  isLegacyBcryptHash,
};
