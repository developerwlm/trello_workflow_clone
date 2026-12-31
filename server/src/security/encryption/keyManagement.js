import crypto from 'crypto';
import env from '../../config/env.js';

const DEV_FALLBACK_SEED = 'taskboard-dev-only-master-key-do-not-use-in-production-v1';

let cachedConfig = null;

function parseKeyMaterial(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return null;

  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }

  // Allow base64 encoded 32-byte key
  try {
    const b64 = Buffer.from(trimmed, 'base64');
    if (b64.length === 32 && b64.toString('base64').replace(/=+$/, '') === trimmed.replace(/=+$/, '')) {
      return b64;
    }
  } catch {
    // Fall through to SHA-256 key derivation if passphrase given
  }

  if (trimmed.length < 32) {
    return null;
  }

  return crypto.createHash('sha256').update(trimmed, 'utf8').digest();
}

function loadKeyringFromEnv() {
  const keys = new Map();
  let isFallbackKey = false;

  const multi = (process.env.DATA_ENCRYPTION_KEYS || '').trim();
  if (multi) {
    for (const part of multi.split(',')) {
      const idx = part.indexOf(':');
      if (idx <= 0) continue;
      const version = part.slice(0, idx).trim();
      const material = parseKeyMaterial(part.slice(idx + 1));
      if (version && material) {
        keys.set(version, material);
      }
    }
  }

  const single = (process.env.DATA_ENCRYPTION_KEY || '').trim();
  if (single) {
    const version = (process.env.ACTIVE_ENCRYPTION_KEY_VERSION || 'v1').trim();
    const material = parseKeyMaterial(single);
    if (material && !keys.has(version)) {
      keys.set(version, material);
    }
  }

  if (keys.size === 0) {
    if (env.isProd) {
      throw new Error(
        'DATA_ENCRYPTION_KEY or DATA_ENCRYPTION_KEYS (min 32 chars) must be configured in production'
      );
    }
    isFallbackKey = true;
    keys.set('v1', crypto.createHash('sha256').update(DEV_FALLBACK_SEED, 'utf8').digest());
  }

  const requestedActive = (process.env.ACTIVE_ENCRYPTION_KEY_VERSION || '').trim();
  const versions = Array.from(keys.keys());
  const activeVersion = requestedActive && keys.has(requestedActive)
    ? requestedActive
    : versions[versions.length - 1];

  return { keys, activeVersion, isFallbackKey };
}

export function reloadKeyring() {
  cachedConfig = loadKeyringFromEnv();
  return cachedConfig;
}

function getKeyring() {
  if (!cachedConfig) {
    cachedConfig = loadKeyringFromEnv();
  }
  return cachedConfig;
}

export function getActiveKeyVersion() {
  return getKeyring().activeVersion;
}

export function getKeyStatus() {
  const { keys, activeVersion, isFallbackKey } = getKeyring();
  return {
    activeVersion,
    availableVersions: Array.from(keys.keys()),
    usingFallbackDevKey: isFallbackKey,
    auditSecretConfigured: Boolean(
      process.env.AUDIT_HMAC_SECRET && process.env.AUDIT_HMAC_SECRET.trim().length >= 32
    ),
  };
}

export function deriveSubkey(purpose = 'fields', keyVersion = null) {
  const { keys, activeVersion } = getKeyring();
  const version = keyVersion || activeVersion;
  const masterKey = keys.get(version);
  if (!masterKey) {
    throw new Error(`Unknown encryption key version: ${version}`);
  }

  const raw = crypto.hkdfSync(
    'sha256',
    masterKey,
    Buffer.from(`taskboard:${version}`, 'utf8'),
    Buffer.from(`purpose:${purpose}`, 'utf8'),
    32
  );

  return {
    keyVersion: version,
    key: Buffer.from(raw),
  };
}

export function getAuditHmacKey() {
  const explicit = (process.env.AUDIT_HMAC_SECRET || '').trim();
  if (explicit.length >= 32) {
    return crypto.createHash('sha256').update(explicit, 'utf8').digest();
  }
  return deriveSubkey('audit').key;
}

export function validateEncryptionSetup() {
  getKeyring();
}

export default {
  reloadKeyring,
  getActiveKeyVersion,
  getKeyStatus,
  deriveSubkey,
  getAuditHmacKey,
  validateEncryptionSetup,
};
