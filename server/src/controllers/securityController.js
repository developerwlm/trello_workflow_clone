import crypto from 'crypto';
import Board from '../models/Board.js';
import Card from '../models/Card.js';
import SecurityAuditLog from '../models/SecurityAuditLog.js';
import SecurityDocument from '../models/SecurityDocument.js';
import SecurityIncident from '../models/SecurityIncident.js';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { verifyAuditLogChain } from '../security/audit/auditIntegrity.js';
import { queryAuditLogs } from '../security/audit/accessHistory.js';
import { recordSecurityAudit } from '../security/audit/auditLogger.js';
import {
  createMfaEnrollmentSecret,
  decryptUserMfaSecret,
  generateRecoveryCodes,
  verifyMfaChallengeToken,
  verifyTotpCode,
  verifyUserMfaOrRecovery,
} from '../security/authentication/mfaService.js';
import { verifyPassword } from '../security/authentication/passwordSecurity.js';
import { issueSessionWithContext } from '../security/authentication/sessionManager.js';
import { verifyBoardAccessContext } from '../security/authorization/boardAccess.js';
import { assertPermission } from '../security/authorization/permissionEngine.js';
import { PERMISSIONS } from '../security/authorization/rolePolicy.js';
import { verifyWorkspaceAccess } from '../security/authorization/workspaceAccess.js';
import { loadAndAuthorizeDocument } from '../security/documents/documentAccess.js';
import { encryptAndStoreDocument } from '../security/documents/documentEncryption.js';
import { verifyDocumentIntegrity } from '../security/documents/documentIntegrity.js';
import { approveVerifiedDocument, quarantineDocument } from '../security/documents/documentQuarantine.js';
import { deleteVaultCiphertext } from '../security/documents/documentStorage.js';
import { deliverAuthorizedDocument } from '../security/documents/documentStreaming.js';
import { validatePdfUpload } from '../security/documents/documentValidation.js';
import { createNewDocumentVersion } from '../security/documents/documentVersioning.js';
import { extractPdfUploadPayload } from '../security/documents/secureUpload.js';
import { maskEmail } from '../security/encryption/dataMasking.js';
import { rotateProtectedFieldBatch } from '../security/encryption/encryptionRotation.js';
import { getKeyStatus } from '../security/encryption/keyManagement.js';
import {
  revokeAllUserSessions,
  setAccountSecurityStatus,
} from '../security/incident/emergencyActions.js';
import { listSecurityIncidents, updateIncidentStatus } from '../security/incident/incidentManager.js';
import { getRecentAlerts } from '../security/monitoring/securityAlerts.js';
import { getRuntimeSecurityMetrics } from '../security/monitoring/securityMetrics.js';
import { getSuspiciousActivitySnapshot } from '../security/monitoring/suspiciousActivity.js';
import { assessAndRecordSecurityEvent } from '../security/monitoring/threatDetection.js';
import { ALLOWED_DOCUMENT_TYPES, DOCUMENT_ACCESS_POLICIES } from '../security/policies/documentPolicy.js';
import securityConfig from '../security/policies/securityConfiguration.js';
import {
  checkAccountLockout,
  clearFailedLoginAttempts,
  recordFailedLoginAttempt,
} from '../security/protection/bruteForceProtection.js';
import { authorizeAndAuditExport } from '../security/protection/exportProtection.js';
import { assertResourceBelongsToBoard, assertValidObjectId } from '../security/protection/idorProtection.js';

// ==================== MFA ENDPOINTS ====================

export const setupMfa = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id).select('+mfa.secretEncrypted +mfa.recoveryCodeHashes');
  if (!user) throw new AppError('User not found', 404);
  if (user.mfa?.enabled) {
    throw new AppError('MFA is already enabled on this account. Disable it before regenerating.', 400);
  }

  const { secretBase32, encryptedSecret, otpauthUrl } = createMfaEnrollmentSecret(user);
  user.mfa = {
    enabled: false,
    secretEncrypted: encryptedSecret,
    recoveryCodeHashes: [],
    verifiedAt: null,
  };
  await user.save();

  await recordSecurityAudit({
    user,
    action: 'security.mfa.setup_initiated',
    resourceType: 'User',
    resourceId: user._id.toString(),
    outcome: 'success',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
  });

  res.status(200).json({
    success: true,
    secretBase32,
    otpauthUrl,
  });
});

export const verifyAndEnableMfa = asyncHandler(async (req, res) => {
  const { code } = req.body;
  const user = await User.findById(req.user._id).select('+mfa.secretEncrypted +mfa.recoveryCodeHashes');
  if (!user || !user.mfa?.secretEncrypted) {
    throw new AppError('MFA setup has not been initiated yet', 400);
  }

  const secret = decryptUserMfaSecret(user);
  if (!secret || !verifyTotpCode(secret, code, 1)) {
    throw new AppError('Invalid verification code. Please check your authenticator app time sync.', 400);
  }

  const { plainCodes, codeHashes } = generateRecoveryCodes();
  user.mfa.enabled = true;
  user.mfa.recoveryCodeHashes = codeHashes;
  user.mfa.verifiedAt = new Date();
  await user.save();

  await recordSecurityAudit({
    user,
    action: 'security.mfa.enabled',
    resourceType: 'User',
    resourceId: user._id.toString(),
    outcome: 'success',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
  });

  res.status(200).json({
    success: true,
    user: user.toSafeObject(),
    recoveryCodes: plainCodes,
  });
});

export const disableMfa = asyncHandler(async (req, res) => {
  const { code, password = '' } = req.body;
  const user = await User.findById(req.user._id).select(
    '+passwordHash +mfa.secretEncrypted +mfa.recoveryCodeHashes'
  );
  if (!user || !user.mfa?.enabled) {
    throw new AppError('MFA is not currently enabled on this account', 400);
  }

  if (user.passwordHash) {
    const pwCheck = await verifyPassword(password, user.passwordHash);
    if (!pwCheck.valid) {
      throw new AppError('Current password is required to disable MFA', 401);
    }
  }

  const codeCheck = verifyUserMfaOrRecovery(user, code);
  if (!codeCheck.valid) {
    throw new AppError('Valid MFA or recovery code is required to disable MFA', 401);
  }

  user.mfa = {
    enabled: false,
    secretEncrypted: '',
    recoveryCodeHashes: [],
    verifiedAt: null,
  };
  await user.save();

  await recordSecurityAudit({
    user,
    action: 'security.mfa.disabled',
    resourceType: 'User',
    resourceId: user._id.toString(),
    outcome: 'success',
    riskLevel: 'MEDIUM',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
  });

  res.status(200).json({
    success: true,
    user: user.toSafeObject(),
  });
});

export const verifyMfaLogin = asyncHandler(async (req, res) => {
  const { mfaChallengeToken, code } = req.body;
  const payload = verifyMfaChallengeToken(mfaChallengeToken);

  const user = await User.findById(payload.sub).select(
    '+refreshTokenHashes +failedLoginAttempts +lockUntil +mfa.secretEncrypted +mfa.recoveryCodeHashes'
  );
  if (!user) {
    throw new AppError('User account not found', 401);
  }

  checkAccountLockout(user);

  if (typeof payload.tv === 'number' && payload.tv !== (user.tokenVersion ?? 0)) {
    throw new AppError('Session invalidated. Please log in again.', 401);
  }

  const verification = verifyUserMfaOrRecovery(user, code);
  if (!verification.valid) {
    await recordFailedLoginAttempt(user, req.security, 'invalid_mfa_code');
    throw new AppError('Invalid authenticator or recovery code', 401);
  }

  await clearFailedLoginAttempts(user);
  await issueSessionWithContext(user, res, req.security || {}, user);

  await recordSecurityAudit({
    user,
    action: verification.usedRecovery ? 'auth.login.mfa_recovery_used' : 'auth.login.mfa_success',
    resourceType: 'User',
    resourceId: user._id.toString(),
    outcome: 'success',
    riskLevel: verification.usedRecovery ? 'MEDIUM' : 'LOW',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
  });

  res.status(200).json({
    success: true,
    user: user.toSafeObject(),
  });
});

// ==================== SECURE DOCUMENT VAULT ENDPOINTS ====================

export const uploadSecureDocument = asyncHandler(async (req, res) => {
  const payload = await extractPdfUploadPayload(req);
  const cardId = assertValidObjectId(payload.fields.cardId, 'cardId');
  const documentType = payload.fields.documentType || 'attachment_pdf';
  const accessPolicy = payload.fields.accessPolicy || 'board_member';

  if (!ALLOWED_DOCUMENT_TYPES.includes(documentType)) {
    throw new AppError('Invalid documentType', 400);
  }
  if (!DOCUMENT_ACCESS_POLICIES.includes(accessPolicy)) {
    throw new AppError('Invalid accessPolicy', 400);
  }

  const card = await Card.findById(cardId);
  if (!card) {
    throw new AppError('Card not found', 404);
  }

  const { board, boardRole } = await verifyBoardAccessContext(card.board, req.user, {
    requiredRole: 'member',
    requiredPermission: PERMISSIONS.DOCUMENT_UPLOAD,
  });

  assertResourceBelongsToBoard(card.board, board._id, 'Card');

  if (accessPolicy === 'board_owner' && boardRole !== 'owner') {
    throw new AppError('Only board owners can create owner-restricted documents', 403);
  }

  const workspaceId = board.workspace || null;
  const usageAgg = await SecurityDocument.aggregate([
    { $match: { board: board._id, status: { $ne: 'deleted' } } },
    { $group: { _id: null, totalBytes: { $sum: '$fileSize' } } },
  ]);
  const currentUsage = usageAgg[0]?.totalBytes || 0;

  let validated;
  try {
    validated = validatePdfUpload({
      buffer: payload.buffer,
      filename: payload.filename,
      mimeType: payload.mimeType,
      documentType,
    });
  } catch (err) {
    await assessAndRecordSecurityEvent({
      user: req.user,
      userId: req.user._id,
      workspaceId,
      boardId: board._id,
      action: 'document.upload.rejected',
      resourceType: 'Card',
      resourceId: card._id.toString(),
      outcome: 'denied',
      signals: ['SUSPICIOUS_PDF_PAYLOAD'],
      signalType: 'upload_failure',
      reqContext: req.security,
      details: { reason: err.message, filename: String(payload.filename || '').slice(0, 120) },
      incidentCategory: 'invalid_document_upload',
      incidentTitle: `Blocked invalid or unsafe document upload by ${req.user.username || req.user._id}`,
    });
    throw err;
  }

  if (currentUsage + validated.fileSize > securityConfig.maxWorkspaceStorageBytes) {
    throw new AppError('Board/Workspace document vault quota exceeded', 413);
  }

  const documentId = `doc_${crypto.randomUUID()}`;
  const stored = await encryptAndStoreDocument({
    plainBuffer: payload.buffer,
    documentId,
    version: 1,
  });

  const isQuarantined = validated.suspiciousSignals.length > 0;
  const doc = await SecurityDocument.create({
    documentId,
    workspace: workspaceId,
    board: board._id,
    card: card._id,
    documentType: validated.documentType,
    originalFilename: validated.cleanFilename,
    storageKey: stored.storageKey,
    mimeType: validated.mimeType,
    fileSize: validated.fileSize,
    uploadedBy: req.user._id,
    uploadedAt: new Date(),
    encryptionVersion: stored.encryptionVersion,
    keyVersion: stored.keyVersion,
    ivHex: stored.ivHex,
    authTagHex: stored.authTagHex,
    integrityHash: stored.integrityHash,
    documentVersion: 1,
    status: isQuarantined ? 'quarantined' : 'pending_verification',
    quarantineReason: isQuarantined
      ? `Suspicious PDF actions detected: ${validated.suspiciousSignals.join(', ')}`
      : '',
    suspiciousSignals: validated.suspiciousSignals,
    accessPolicy,
    lastIntegrityCheckAt: new Date(),
    lastIntegrityValid: true,
  });

  if (isQuarantined) {
    await quarantineDocument(doc, doc.quarantineReason, req.user, req.security);
  } else {
    await assessAndRecordSecurityEvent({
      user: req.user,
      userId: req.user._id,
      workspaceId,
      boardId: board._id,
      action: 'document.uploaded',
      resourceType: 'SecurityDocument',
      resourceId: doc.documentId,
      outcome: 'success',
      signals: [],
      reqContext: req.security,
      details: {
        filename: doc.originalFilename,
        fileSize: doc.fileSize,
        status: doc.status,
      },
    });
  }

  res.status(201).json({
    success: true,
    document: doc.toSafeMetadata(),
  });
});

export const listBoardOrCardDocuments = asyncHandler(async (req, res) => {
  const { boardId = '', cardId = '' } = req.query;
  let targetBoardId = boardId;
  let filter = { status: { $ne: 'deleted' } };

  if (cardId) {
    const validCardId = assertValidObjectId(cardId, 'cardId');
    const card = await Card.findById(validCardId).select('board');
    if (!card) throw new AppError('Card not found', 404);
    targetBoardId = card.board.toString();
    filter.card = card._id;
  } else if (boardId) {
    targetBoardId = assertValidObjectId(boardId, 'boardId');
    filter.board = targetBoardId;
  } else {
    throw new AppError('boardId or cardId query parameter is required', 400);
  }

  const { boardRole } = await verifyBoardAccessContext(targetBoardId, req.user, {
    requiredRole: 'member',
    requiredPermission: PERMISSIONS.DOCUMENT_VIEW,
  });

  const docs = await SecurityDocument.find(filter)
    .populate('uploadedBy', 'name username avatarUrl')
    .sort({ uploadedAt: -1 });

  const visibleDocs = docs
    .filter((d) => {
      if (d.accessPolicy === 'board_owner' && boardRole !== 'owner' && req.user.securityRole !== 'security_admin') {
        return false;
      }
      return true;
    })
    .map((d) => d.toSafeMetadata());

  res.status(200).json({
    success: true,
    documents: visibleDocs,
  });
});

export const getDocumentMetadata = asyncHandler(async (req, res) => {
  const { document } = await loadAndAuthorizeDocument(req.params.documentId, req.user, {
    requiredPermission: PERMISSIONS.DOCUMENT_VIEW,
    allowUnverified: true,
  });

  await document.populate('uploadedBy', 'name username avatarUrl');
  res.status(200).json({
    success: true,
    document: document.toSafeMetadata(),
  });
});

export const viewSecureDocument = asyncHandler(async (req, res) => {
  const { document } = await loadAndAuthorizeDocument(req.params.documentId, req.user, {
    requiredPermission: PERMISSIONS.DOCUMENT_VIEW,
    allowUnverified: false,
    includeSecrets: true,
  });

  return deliverAuthorizedDocument({
    document,
    user: req.user,
    mode: 'view',
    res,
    reqContext: req.security,
  });
});

export const downloadSecureDocument = asyncHandler(async (req, res) => {
  const { document } = await loadAndAuthorizeDocument(req.params.documentId, req.user, {
    requiredPermission: PERMISSIONS.DOCUMENT_DOWNLOAD,
    allowUnverified: false,
    includeSecrets: true,
  });

  return deliverAuthorizedDocument({
    document,
    user: req.user,
    mode: 'download',
    res,
    reqContext: req.security,
  });
});

export const verifySecureDocument = asyncHandler(async (req, res) => {
  const { document } = await loadAndAuthorizeDocument(req.params.documentId, req.user, {
    requiredPermission: PERMISSIONS.DOCUMENT_VERIFY,
    allowUnverified: true,
    includeSecrets: true,
  });

  const integrity = await verifyDocumentIntegrity(document, req.user, req.security);
  if (!integrity.valid) {
    throw new AppError('Cannot approve document: cryptographic integrity verification failed', 422);
  }

  const updated = await approveVerifiedDocument(document, req.user, req.security);
  res.status(200).json({
    success: true,
    document: updated.toSafeMetadata(),
    integrity,
  });
});

export const verifyDocumentIntegrityEndpoint = asyncHandler(async (req, res) => {
  const { document } = await loadAndAuthorizeDocument(req.params.documentId, req.user, {
    requiredPermission: PERMISSIONS.DOCUMENT_VIEW,
    allowUnverified: true,
    includeSecrets: true,
  });

  const integrity = await verifyDocumentIntegrity(document, req.user, req.security);
  res.status(integrity.valid ? 200 : 422).json({
    success: integrity.valid,
    document: document.toSafeMetadata(),
    integrity,
  });
});

export const quarantineSecureDocumentEndpoint = asyncHandler(async (req, res) => {
  const { document } = await loadAndAuthorizeDocument(req.params.documentId, req.user, {
    requiredPermission: PERMISSIONS.DOCUMENT_VERIFY,
    allowUnverified: true,
  });

  const reason = String(req.body?.reason || 'Manually quarantined by administrator').trim();
  const updated = await quarantineDocument(document, reason, req.user, req.security);

  res.status(200).json({
    success: true,
    document: updated.toSafeMetadata(),
  });
});

export const replaceSecureDocument = asyncHandler(async (req, res) => {
  const { document } = await loadAndAuthorizeDocument(req.params.documentId, req.user, {
    requiredPermission: PERMISSIONS.DOCUMENT_REPLACE,
    allowUnverified: true,
    includeSecrets: true,
  });

  const payload = await extractPdfUploadPayload(req);
  const validated = validatePdfUpload({
    buffer: payload.buffer,
    filename: payload.filename,
    mimeType: payload.mimeType,
    documentType: document.documentType,
  });

  const updated = await createNewDocumentVersion({
    document,
    plainBuffer: payload.buffer,
    originalFilename: validated.cleanFilename,
    fileSize: validated.fileSize,
    suspiciousSignals: validated.suspiciousSignals,
    actor: req.user,
  });

  await recordSecurityAudit({
    user: req.user,
    workspaceId: updated.workspace || null,
    boardId: updated.board,
    action: 'document.replaced',
    resourceType: 'SecurityDocument',
    resourceId: updated.documentId,
    outcome: 'success',
    riskLevel: updated.status === 'quarantined' ? 'HIGH' : 'LOW',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
    details: {
      newVersion: updated.documentVersion,
      filename: updated.originalFilename,
      status: updated.status,
    },
  });

  res.status(200).json({
    success: true,
    document: updated.toSafeMetadata(),
  });
});

export const deleteSecureDocument = asyncHandler(async (req, res) => {
  const { document } = await loadAndAuthorizeDocument(req.params.documentId, req.user, {
    requiredPermission: PERMISSIONS.DOCUMENT_DELETE,
    allowUnverified: true,
    includeSecrets: true,
  });

  await deleteVaultCiphertext(document.storageKey);
  for (const prev of document.previousVersions || []) {
    await deleteVaultCiphertext(prev.storageKey).catch(() => {});
  }

  document.status = 'deleted';
  document.deletedAt = new Date();
  document.deletedBy = req.user._id;
  await document.save();

  await recordSecurityAudit({
    user: req.user,
    workspaceId: document.workspace || null,
    boardId: document.board,
    action: 'document.deleted',
    resourceType: 'SecurityDocument',
    resourceId: document.documentId,
    outcome: 'success',
    riskLevel: 'MEDIUM',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
    details: { filename: document.originalFilename, version: document.documentVersion },
  });

  res.status(200).json({
    success: true,
    message: 'Document securely deleted from vault',
  });
});

// ==================== DATA LOSS PREVENTION / EXPORT AUDIT ====================

export const recordWorkspaceExportEvent = asyncHandler(async (req, res) => {
  const { workspaceId, exportFormat = 'xlsx', boardCount = 0 } = req.body;
  const { workspace } = await verifyWorkspaceAccess(workspaceId, req.user, {
    requiredPermission: PERMISSIONS.WORKSPACE_EXPORT,
  });

  await authorizeAndAuditExport({
    user: req.user,
    exportType: exportFormat,
    resourceType: 'Workspace',
    resourceId: workspace._id.toString(),
    workspaceId: workspace._id,
    recordCount: Number(boardCount) || 0,
    reqContext: req.security,
  });

  res.status(200).json({
    success: true,
    audited: true,
  });
});

// ==================== SECURITY ADMIN DASHBOARD ENDPOINTS ====================

export const getSecurityOverview = asyncHandler(async (req, res) => {
  const [
    totalUsers,
    mfaEnabledUsers,
    lockedUsers,
    suspendedUsers,
    securityAdmins,
    totalWorkspaces,
    totalBoards,
    totalCards,
    docCounts,
    openIncidents,
    auditCount,
    failedAuthLast24h,
    exportsLast24h,
    auditVerification,
    recentIncidents,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ 'mfa.enabled': true }),
    User.countDocuments({ accountStatus: 'locked' }),
    User.countDocuments({ accountStatus: 'suspended' }),
    User.countDocuments({ securityRole: 'security_admin' }),
    Workspace.countDocuments({}),
    Board.countDocuments({ isArchived: false }),
    Card.countDocuments({ isArchived: false }),
    SecurityDocument.aggregate([
      { $match: { status: { $ne: 'deleted' } } },
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalBytes: { $sum: '$fileSize' },
        },
      },
    ]),
    SecurityIncident.countDocuments({ status: { $in: ['open', 'investigating'] } }),
    SecurityAuditLog.countDocuments({}),
    SecurityAuditLog.countDocuments({
      action: { $regex: /^auth\./ },
      outcome: 'denied',
      timestamp: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    }),
    SecurityAuditLog.countDocuments({
      action: { $regex: /^data\.export\./ },
      timestamp: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    }),
    verifyAuditLogChain({ limit: 200 }),
    listSecurityIncidents({ limit: 10 }),
  ]);

  const docsByStatus = {
    pending_verification: 0,
    verified: 0,
    quarantined: 0,
    total: 0,
    totalBytes: 0,
    integrityFailures: await SecurityDocument.countDocuments({
      status: { $ne: 'deleted' },
      lastIntegrityValid: false,
    }),
  };

  for (const row of docCounts) {
    if (Object.prototype.hasOwnProperty.call(docsByStatus, row._id)) {
      docsByStatus[row._id] = row.count;
    }
    docsByStatus.total += row.count;
    docsByStatus.totalBytes += row.totalBytes;
  }

  const keyStatus = getKeyStatus();
  const unresolvedRisks = [];
  if (keyStatus.usingFallbackDevKey) {
    unresolvedRisks.push(
      'Development fallback encryption key is active; configure DATA_ENCRYPTION_KEY in production environment.'
    );
  }
  if (!keyStatus.auditSecretConfigured) {
    unresolvedRisks.push(
      'Dedicated AUDIT_HMAC_SECRET is not set; audit chain derives key from master keyring.'
    );
  }
  if (mfaEnabledUsers < totalUsers) {
    unresolvedRisks.push(
      `${totalUsers - mfaEnabledUsers} of ${totalUsers} user account(s) have not enrolled in TOTP MFA.`
    );
  }
  if (docsByStatus.quarantined > 0) {
    unresolvedRisks.push(`${docsByStatus.quarantined} uploaded PDF(s) are currently quarantined.`);
  }
  if (docsByStatus.integrityFailures > 0) {
    unresolvedRisks.push(
      `${docsByStatus.integrityFailures} vault document(s) failed SHA-256 integrity checks.`
    );
  }
  if (openIncidents > 0) {
    unresolvedRisks.push(`${openIncidents} security incident(s) require investigation or containment.`);
  }
  if (!auditVerification.verified) {
    unresolvedRisks.push('Audit log cryptographic hash chain reported integrity discrepancies.');
  }

  const status =
    openIncidents > 0 || docsByStatus.integrityFailures > 0 || !auditVerification.verified
      ? 'attention_required'
      : unresolvedRisks.length > 0
        ? 'hardened_with_advisories'
        : 'verified_controls_active';

  res.status(200).json({
    success: true,
    overview: {
      status,
      unresolvedRisks,
      productionDomain: securityConfig.productionDomain,
      keyManagement: keyStatus,
      auditIntegrity: auditVerification,
      counts: {
        users: totalUsers,
        mfaEnabledUsers,
        lockedUsers,
        suspendedUsers,
        securityAdmins,
        workspaces: totalWorkspaces,
        activeBoards: totalBoards,
        activeCards: totalCards,
        openIncidents,
        totalAuditEvents: auditCount,
        failedAuthLast24h,
        exportsLast24h,
      },
      documents: docsByStatus,
      runtimeMetrics: getRuntimeSecurityMetrics(),
      suspiciousActors: getSuspiciousActivitySnapshot(),
      recentAlerts: getRecentAlerts(15),
      recentIncidents,
    },
  });
});

export const getSecurityAuditLogs = asyncHandler(async (req, res) => {
  const result = await queryAuditLogs(req.query);
  res.status(200).json({
    success: true,
    ...result,
  });
});

export const verifySecurityAuditChainEndpoint = asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 500, 10), 2000);
  const result = await verifyAuditLogChain({ limit });
  res.status(result.verified ? 200 : 422).json({
    success: result.verified,
    verification: result,
  });
});

export const exportSecurityAuditLogs = asyncHandler(async (req, res) => {
  const result = await queryAuditLogs({ ...req.query, page: 1, limit: 100 });
  await authorizeAndAuditExport({
    user: req.user,
    exportType: 'security_audit_logs',
    resourceType: 'SecurityAuditLog',
    resourceId: 'audit_export',
    recordCount: result.logs.length,
    reqContext: req.security,
  });

  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', 'attachment; filename="taskboard-security-audit.json"');
  res.status(200).send(JSON.stringify({ exportedAt: new Date().toISOString(), logs: result.logs }, null, 2));
});

export const getSecurityIncidents = asyncHandler(async (req, res) => {
  const incidents = await listSecurityIncidents(req.query);
  res.status(200).json({
    success: true,
    incidents,
  });
});

export const patchSecurityIncident = asyncHandler(async (req, res) => {
  const updated = await updateIncidentStatus(
    req.params.incidentId,
    req.body,
    req.user,
    req.security
  );
  res.status(200).json({
    success: true,
    incident: updated,
  });
});

export const listEmployeeSecurityProfiles = asyncHandler(async (_req, res) => {
  const users = await User.find({})
    .select(
      'name username email securityRole accountStatus mfa.enabled mfa.verifiedAt lastLoginAt lastLoginIpMasked createdAt refreshTokenHashes'
    )
    .sort({ createdAt: 1 })
    .lean();

  const now = new Date();
  const employees = users.map((u) => {
    const activeSessions = (u.refreshTokenHashes || []).filter(
      (s) => s.expiresAt && s.expiresAt > now
    ).length;
    return {
      _id: u._id,
      name: u.name,
      username: u.username || '',
      emailMasked: maskEmail(u.email),
      securityRole: u.securityRole || 'user',
      accountStatus: u.accountStatus || 'active',
      mfaEnabled: Boolean(u.mfa?.enabled),
      lastLoginAt: u.lastLoginAt || null,
      lastLoginIpMasked: u.lastLoginIpMasked || '',
      activeSessionCount: activeSessions,
    };
  });

  res.status(200).json({
    success: true,
    employees,
  });
});

export const lockUserAccountEndpoint = asyncHandler(async (req, res) => {
  const { userId, reason = 'Security administrator lock', status = 'suspended' } = req.body;
  assertValidObjectId(userId, 'userId');
  const nextStatus = status === 'locked' ? 'locked' : 'suspended';
  const user = await setAccountSecurityStatus(userId, nextStatus, req.user, reason, req.security);
  res.status(200).json({
    success: true,
    accountStatus: user.accountStatus,
  });
});

export const unlockUserAccountEndpoint = asyncHandler(async (req, res) => {
  const { userId, reason = 'Security administrator unlock' } = req.body;
  assertValidObjectId(userId, 'userId');
  const user = await setAccountSecurityStatus(userId, 'active', req.user, reason, req.security);
  res.status(200).json({
    success: true,
    accountStatus: user.accountStatus,
  });
});

export const revokeUserSessionsEndpoint = asyncHandler(async (req, res) => {
  const { userId, reason = 'Security administrator session revocation' } = req.body;
  assertValidObjectId(userId, 'userId');
  await revokeAllUserSessions(userId, req.user, reason, req.security);
  res.status(200).json({
    success: true,
    message: 'All sessions revoked for user',
  });
});

export const updateSecurityRoleEndpoint = asyncHandler(async (req, res) => {
  const targetId = assertValidObjectId(req.params.userId, 'userId');
  const { securityRole } = req.body;
  if (!['user', 'security_admin'].includes(securityRole)) {
    throw new AppError('Invalid securityRole', 400);
  }
  if (targetId === req.user._id.toString() && securityRole !== 'security_admin') {
    const adminCount = await User.countDocuments({ securityRole: 'security_admin' });
    if (adminCount <= 1) {
      throw new AppError('At least one security_admin account must remain active', 400);
    }
  }

  const target = await User.findByIdAndUpdate(
    targetId,
    { $set: { securityRole } },
    { new: true }
  );
  if (!target) throw new AppError('Target user not found', 404);

  await recordSecurityAudit({
    user: req.user,
    action: 'security.role.updated',
    resourceType: 'User',
    resourceId: targetId,
    outcome: 'success',
    riskLevel: 'HIGH',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
    details: { securityRole },
  });

  res.status(200).json({
    success: true,
    user: target.toSafeObject(),
  });
});

export const listAdminVaultDocuments = asyncHandler(async (req, res) => {
  const { status = '' } = req.query;
  const filter = { status: { $ne: 'deleted' } };
  if (status && ['pending_verification', 'verified', 'quarantined'].includes(status)) {
    filter.status = status;
  }

  const docs = await SecurityDocument.find(filter)
    .populate('board', 'title')
    .populate('uploadedBy', 'name username')
    .sort({ uploadedAt: -1 })
    .limit(100);

  res.status(200).json({
    success: true,
    documents: docs.map((d) => d.toSafeMetadata()),
  });
});

export const getEncryptionKeyStatusEndpoint = asyncHandler(async (_req, res) => {
  res.status(200).json({
    success: true,
    keyStatus: getKeyStatus(),
  });
});

export const rotateEncryptionKeysEndpoint = asyncHandler(async (req, res) => {
  const dryRun = req.body?.dryRun !== false;
  const targetKeyVersion = req.body?.targetKeyVersion || null;
  const result = await rotateProtectedFieldBatch({
    targetKeyVersion,
    dryRun,
    limit: 200,
  });

  await recordSecurityAudit({
    user: req.user,
    action: dryRun ? 'security.keys.rotation_dry_run' : 'security.keys.rotation_executed',
    resourceType: 'KeyManagement',
    outcome: result.errors.length === 0 ? 'success' : 'error',
    riskLevel: dryRun ? 'LOW' : 'HIGH',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
    details: result,
  });

  res.status(200).json({
    success: true,
    rotation: result,
  });
});
