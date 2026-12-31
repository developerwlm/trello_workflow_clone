import path from 'path';
import { fileURLToPath } from 'url';
import env from '../../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PRODUCTION_ORIGINS = ['https://taskboard.whitelabelmedia.in'];

export function getTrustedOrigins() {
  const configured = Array.isArray(env.allowedOrigins) ? env.allowedOrigins : [];
  if (env.isProd) {
    return Array.from(new Set([...DEFAULT_PRODUCTION_ORIGINS, ...configured]));
  }
  return Array.from(new Set([...configured, ...DEFAULT_PRODUCTION_ORIGINS]));
}

export const securityConfig = {
  productionDomain: 'taskboard.whitelabelmedia.in',
  productionOrigin: 'https://taskboard.whitelabelmedia.in',

  // Authentication & Lockout
  passwordHashAlgorithm: 'scrypt',
  scryptParams: {
    N: 32768,
    r: 8,
    p: 1,
    keylen: 64,
  },
  maxFailedLoginAttempts: Number(process.env.SECURITY_MAX_LOGIN_ATTEMPTS) || 5,
  accountLockoutMs: (Number(process.env.SECURITY_LOCKOUT_MINUTES) || 15) * 60 * 1000,
  stepUpMaxAgeMs: (Number(process.env.SECURITY_STEPUP_MINUTES) || 15) * 60 * 1000,

  // MFA
  mfaIssuer: 'TaskBoard (taskboard.whitelabelmedia.in)',
  mfaRecoveryCodeCount: 8,

  // Document Vault
  documentVaultDir: path.resolve(
    process.env.DOCUMENT_VAULT_DIR || path.resolve(__dirname, '../../../storage/private_vault')
  ),
  maxDocumentSizeBytes: (Number(process.env.MAX_DOCUMENT_SIZE_MB) || 10) * 1024 * 1024,
  maxWorkspaceStorageBytes: (Number(process.env.MAX_WORKSPACE_STORAGE_MB) || 250) * 1024 * 1024,

  // Export & DLP limits
  exportWindowMs: 15 * 60 * 1000,
  maxExportsPerWindow: Number(process.env.SECURITY_MAX_EXPORTS_PER_WINDOW) || 10,
  maxDocumentDownloadsPerWindow: Number(process.env.SECURITY_MAX_DOC_DOWNLOADS_PER_WINDOW) || 60,

  // Risk thresholds
  riskThresholds: {
    lowMax: 24,
    mediumMax: 49,
    highMax: 74,
    criticalMin: 75,
  },
  highRiskAutoRestrictMs: 15 * 60 * 1000,
};

export default securityConfig;
