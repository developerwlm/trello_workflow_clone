const REDACTED_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'passwordhash',
  'token',
  'accesstoken',
  'refreshtoken',
  'refreshtokenhashes',
  'resetpasswordtokenhash',
  'secret',
  'secretencrypted',
  'totpsecret',
  'code',
  'recoverycode',
  'authorization',
  'cookie',
  'smtp_pass',
  'jwt_access_secret',
  'jwt_refresh_secret',
  'data_encryption_key',
  'data_encryption_keys',
]);

export function maskEmail(email) {
  const str = String(email || '').trim();
  if (!str || !str.includes('@')) return '';
  const [local, domain] = str.split('@');
  const visible = local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, Math.min(6, local.length - visible.length || 3)))}@${domain}`;
}

export function maskMobile(mobile) {
  const digits = String(mobile || '').replace(/\s+/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return 'XXXX';
  return `${'X'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

export function maskIdentifier(value) {
  const str = String(value || '').trim();
  if (!str) return '';
  if (str.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, str.length - 4))}${str.slice(-4)}`;
}

export function maskIpAddress(ip) {
  const raw = String(ip || '').trim();
  if (!raw) return 'unknown';
  if (raw.includes('.')) {
    const parts = raw.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.x.x`;
    }
  }
  if (raw.includes(':')) {
    const parts = raw.split(':').filter(Boolean);
    return `${parts.slice(0, 2).join(':')}::xxxx`;
  }
  return 'masked';
}

export function redactSensitiveObject(input, depth = 0) {
  if (input === null || input === undefined) return input;
  if (depth > 5) return '[TRUNCATED]';
  if (typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.slice(0, 20).map((item) => redactSensitiveObject(item, depth + 1));
  }

  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (REDACTED_KEYS.has(String(k).toLowerCase())) {
      out[k] = '[REDACTED]';
    } else {
      out[k] = redactSensitiveObject(v, depth + 1);
    }
  }
  return out;
}

export default {
  maskEmail,
  maskMobile,
  maskIdentifier,
  maskIpAddress,
  redactSensitiveObject,
};
