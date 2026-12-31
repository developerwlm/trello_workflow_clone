import crypto from 'crypto';
import AppError from '../../utils/AppError.js';
import { deriveSubkey } from './keyManagement.js';

const ENVELOPE_PREFIX = 'enc:v1';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

export function isEncryptedEnvelope(value) {
  return typeof value === 'string' && value.startsWith(`${ENVELOPE_PREFIX}:`);
}

export function encryptString(plaintext, { purpose = 'fields', keyVersion = null, aad = '' } = {}) {
  if (plaintext === null || plaintext === undefined) return plaintext;
  const str = String(plaintext);
  if (!str) return '';

  const { key, keyVersion: resolvedVersion } = deriveSubkey(purpose, keyVersion);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  if (aad) {
    cipher.setAAD(Buffer.from(String(aad), 'utf8'));
  }

  const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    ENVELOPE_PREFIX,
    resolvedVersion,
    iv.toString('base64url'),
    authTag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':');
}

export function decryptString(payload, { purpose = 'fields', aad = '' } = {}) {
  if (payload === null || payload === undefined || payload === '') return '';
  if (!isEncryptedEnvelope(payload)) {
    return String(payload);
  }

  const parts = String(payload).split(':');
  // Format: enc : v1 : keyVersion : iv : tag : ciphertext
  if (parts.length !== 6) {
    throw new AppError('Invalid encrypted field envelope', 500);
  }

  const [, , keyVersion, ivB64, tagB64, dataB64] = parts;
  const { key } = deriveSubkey(purpose, keyVersion);
  const iv = Buffer.from(ivB64, 'base64url');
  const authTag = Buffer.from(tagB64, 'base64url');
  const encrypted = Buffer.from(dataB64, 'base64url');

  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    if (aad) {
      decipher.setAAD(Buffer.from(String(aad), 'utf8'));
    }
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new AppError('Failed to decrypt protected data or integrity verification failed', 500);
  }
}

export function encryptBuffer(plainBuffer, { purpose = 'documents', keyVersion = null, aad = '' } = {}) {
  const input = Buffer.isBuffer(plainBuffer) ? plainBuffer : Buffer.from(plainBuffer);
  const { key, keyVersion: resolvedVersion } = deriveSubkey(purpose, keyVersion);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  if (aad) {
    cipher.setAAD(Buffer.from(String(aad), 'utf8'));
  }

  const ciphertext = Buffer.concat([cipher.update(input), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const integrityHash = crypto.createHash('sha256').update(input).digest('hex');

  return {
    ciphertext,
    ivHex: iv.toString('hex'),
    authTagHex: authTag.toString('hex'),
    keyVersion: resolvedVersion,
    encryptionVersion: 'aes-256-gcm-v1',
    integrityHash,
  };
}

export function decryptBuffer(
  ciphertext,
  { purpose = 'documents', keyVersion = 'v1', ivHex, authTagHex, aad = '' } = {}
) {
  if (!ivHex || !authTagHex) {
    throw new AppError('Missing cryptographic metadata for document decryption', 500);
  }

  const { key } = deriveSubkey(purpose, keyVersion);
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');

  try {
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    if (aad) {
      decipher.setAAD(Buffer.from(String(aad), 'utf8'));
    }
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new AppError('Document decryption failed or file integrity tag mismatch', 500);
  }
}

export function computeSha256Hex(bufferOrString) {
  return crypto.createHash('sha256').update(bufferOrString).digest('hex');
}

export default {
  isEncryptedEnvelope,
  encryptString,
  decryptString,
  encryptBuffer,
  decryptBuffer,
  computeSha256Hex,
};
