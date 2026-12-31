import crypto from 'crypto';
import { decryptString, encryptString, isEncryptedEnvelope } from './encryptionService.js';
import { deriveSubkey } from './keyManagement.js';

export function encryptSensitiveField(value, context = 'user') {
  if (value === null || value === undefined || value === '') return '';
  if (isEncryptedEnvelope(value)) return value;
  return encryptString(value, { purpose: 'fields', aad: context });
}

export function decryptSensitiveField(value, context = 'user') {
  if (value === null || value === undefined || value === '') return '';
  if (!isEncryptedEnvelope(value)) return String(value);
  return decryptString(value, { purpose: 'fields', aad: context });
}

export function computeBlindIndex(value, namespace = 'lookup') {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return '';
  const { key } = deriveSubkey('blind-index');
  return crypto
    .createHmac('sha256', key)
    .update(`${namespace}:${normalized}`, 'utf8')
    .digest('hex');
}

export default {
  encryptSensitiveField,
  decryptSensitiveField,
  computeBlindIndex,
};
