import { Router } from 'express';
import { z } from 'zod';
import {
  deleteSecureDocument,
  disableMfa,
  downloadSecureDocument,
  exportSecurityAuditLogs,
  getDocumentMetadata,
  getEncryptionKeyStatusEndpoint,
  getSecurityAuditLogs,
  getSecurityIncidents,
  getSecurityOverview,
  listAdminVaultDocuments,
  listBoardOrCardDocuments,
  listEmployeeSecurityProfiles,
  lockUserAccountEndpoint,
  patchSecurityIncident,
  quarantineSecureDocumentEndpoint,
  recordWorkspaceExportEvent,
  replaceSecureDocument,
  revokeUserSessionsEndpoint,
  rotateEncryptionKeysEndpoint,
  setupMfa,
  unlockUserAccountEndpoint,
  updateSecurityRoleEndpoint,
  uploadSecureDocument,
  verifyAndEnableMfa,
  verifyDocumentIntegrityEndpoint,
  verifyMfaLogin,
  verifySecureDocument,
  verifySecurityAuditChainEndpoint,
  viewSecureDocument,
} from '../controllers/securityController.js';
import validate from '../middleware/validate.js';
import {
  authenticateZeroTrust,
  requireSecurityAdmin,
} from '../security/authentication/authMiddleware.js';
import {
  securityDocumentAccessLimiter,
  securityDocumentUploadLimiter,
  securityExportLimiter,
  securityMfaLimiter,
} from '../security/protection/rateLimiter.js';

const router = Router();

const mfaVerifySchema = {
  body: z.object({
    code: z.string().trim().min(4).max(32),
  }),
};

const mfaDisableSchema = {
  body: z.object({
    code: z.string().trim().min(4).max(32),
    password: z.string().max(128).optional().default(''),
  }),
};

const mfaLoginVerifySchema = {
  body: z.object({
    mfaChallengeToken: z.string().trim().min(10),
    code: z.string().trim().min(4).max(32),
  }),
};

const exportEventSchema = {
  body: z.object({
    workspaceId: z.string().trim().min(1),
    exportFormat: z.enum(['xlsx', 'json', 'csv']).default('xlsx'),
    boardCount: z.number().int().min(0).max(5000).optional().default(0),
  }),
};

const incidentPatchSchema = {
  body: z.object({
    status: z.enum(['open', 'investigating', 'contained', 'resolved', 'false_positive']),
    note: z.string().trim().max(1000).optional().default(''),
  }),
};

const userActionSchema = {
  body: z.object({
    userId: z.string().trim().min(1),
    reason: z.string().trim().max(500).optional().default(''),
    status: z.enum(['locked', 'suspended']).optional(),
  }),
};

const rolePatchSchema = {
  body: z.object({
    securityRole: z.enum(['user', 'security_admin']),
  }),
};

// Public MFA login step (rate limited)
router.post(
  '/mfa/login-verify',
  securityMfaLimiter,
  validate(mfaLoginVerifySchema),
  verifyMfaLogin
);

// All routes below require authenticated Zero-Trust identity
router.use(authenticateZeroTrust);

// User MFA self-service
router.post('/mfa/setup', securityMfaLimiter, setupMfa);
router.post('/mfa/verify', securityMfaLimiter, validate(mfaVerifySchema), verifyAndEnableMfa);
router.post('/mfa/disable', securityMfaLimiter, validate(mfaDisableSchema), disableMfa);

// Workspace export DLP audit
router.post(
  '/events/export',
  securityExportLimiter,
  validate(exportEventSchema),
  recordWorkspaceExportEvent
);

// Secure Private PDF Document Vault
router.post('/documents/upload', securityDocumentUploadLimiter, uploadSecureDocument);
router.get('/documents', listBoardOrCardDocuments);
router.get('/documents/:documentId/metadata', getDocumentMetadata);
router.get('/documents/:documentId/view', securityDocumentAccessLimiter, viewSecureDocument);
router.get('/documents/:documentId/download', securityDocumentAccessLimiter, downloadSecureDocument);
router.post('/documents/:documentId/verify', verifySecureDocument);
router.post('/documents/:documentId/verify-integrity', verifyDocumentIntegrityEndpoint);
router.post('/documents/:documentId/quarantine', quarantineSecureDocumentEndpoint);
router.post('/documents/:documentId/replace', securityDocumentUploadLimiter, replaceSecureDocument);
router.delete('/documents/:documentId', deleteSecureDocument);

// Security Administrator Operations
router.use(requireSecurityAdmin);

router.get('/overview', getSecurityOverview);
router.get('/audit-logs', getSecurityAuditLogs);
router.get('/audit-logs/verify', verifySecurityAuditChainEndpoint);
router.get('/audit-logs/export', securityExportLimiter, exportSecurityAuditLogs);
router.get('/incidents', getSecurityIncidents);
router.patch('/incidents/:incidentId', validate(incidentPatchSchema), patchSecurityIncident);
router.get('/documents/admin/all', listAdminVaultDocuments);
router.get('/employees', listEmployeeSecurityProfiles);
router.post('/emergency/lock-user', validate(userActionSchema), lockUserAccountEndpoint);
router.post('/emergency/unlock-user', validate(userActionSchema), unlockUserAccountEndpoint);
router.post('/emergency/revoke-sessions', validate(userActionSchema), revokeUserSessionsEndpoint);
router.patch('/users/:userId/security-role', validate(rolePatchSchema), updateSecurityRoleEndpoint);
router.get('/keys/status', getEncryptionKeyStatusEndpoint);
router.post('/keys/rotate', rotateEncryptionKeysEndpoint);

export default router;
