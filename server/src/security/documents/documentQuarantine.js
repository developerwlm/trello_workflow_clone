import { assessAndRecordSecurityEvent } from '../monitoring/threatDetection.js';

export async function quarantineDocument(document, reason, actor = null, reqContext = {}) {
  document.status = 'quarantined';
  document.quarantineReason = String(reason || 'Flagged for security review').slice(0, 500);
  await document.save();

  await assessAndRecordSecurityEvent({
    user: actor,
    userId: actor?._id || null,
    workspaceId: document.workspace || null,
    boardId: document.board,
    action: 'document.quarantined',
    resourceType: 'SecurityDocument',
    resourceId: document.documentId,
    outcome: 'success',
    signals: ['SUSPICIOUS_PDF_PAYLOAD'],
    signalType: 'upload_failure',
    reqContext,
    details: { reason: document.quarantineReason, filename: document.originalFilename },
    incidentCategory: 'quarantined_document',
    incidentTitle: `PDF quarantined: ${document.originalFilename}`,
  });

  return document;
}

export async function approveVerifiedDocument(document, actor, reqContext = {}) {
  document.status = 'verified';
  document.quarantineReason = '';
  document.verifiedBy = actor._id;
  document.verifiedAt = new Date();
  await document.save();

  await assessAndRecordSecurityEvent({
    user: actor,
    userId: actor._id,
    workspaceId: document.workspace || null,
    boardId: document.board,
    action: 'document.verified',
    resourceType: 'SecurityDocument',
    resourceId: document.documentId,
    outcome: 'success',
    signals: [],
    reqContext,
    details: { filename: document.originalFilename, version: document.documentVersion },
  });

  return document;
}

export default {
  quarantineDocument,
  approveVerifiedDocument,
};
