import { assessAndRecordSecurityEvent } from '../monitoring/threatDetection.js';
import { decryptAndVerifyDocument } from './documentEncryption.js';

export async function verifyDocumentIntegrity(document, actor = null, reqContext = {}) {
  try {
    const { computedHash } = await decryptAndVerifyDocument(document);
    document.lastIntegrityCheckAt = new Date();
    document.lastIntegrityValid = true;
    await document.save();

    await assessAndRecordSecurityEvent({
      user: actor,
      userId: actor?._id || null,
      workspaceId: document.workspace || null,
      boardId: document.board,
      action: 'document.integrity.verified',
      resourceType: 'SecurityDocument',
      resourceId: document.documentId,
      outcome: 'success',
      signals: [],
      reqContext,
      details: { integrityHash: computedHash },
    });

    return {
      valid: true,
      integrityHash: computedHash,
      checkedAt: document.lastIntegrityCheckAt,
    };
  } catch (err) {
    document.lastIntegrityCheckAt = new Date();
    document.lastIntegrityValid = false;
    await document.save();

    await assessAndRecordSecurityEvent({
      user: actor,
      userId: actor?._id || null,
      workspaceId: document.workspace || null,
      boardId: document.board,
      action: 'document.integrity.failed',
      resourceType: 'SecurityDocument',
      resourceId: document.documentId,
      outcome: 'error',
      signals: ['DOCUMENT_INTEGRITY_FAILURE'],
      reqContext,
      details: { error: err.message },
      incidentCategory: 'document_integrity_failure',
      incidentTitle: `Document integrity verification failed for ${document.originalFilename}`,
    });

    return {
      valid: false,
      integrityHash: document.integrityHash,
      reason: err.message,
      checkedAt: document.lastIntegrityCheckAt,
    };
  }
}

export default {
  verifyDocumentIntegrity,
};
