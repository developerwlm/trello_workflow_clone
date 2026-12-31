import AppError from '../../utils/AppError.js';
import { getDocumentSecurityHeaders } from '../policies/documentPolicy.js';
import { assessAndRecordSecurityEvent } from '../monitoring/threatDetection.js';
import { decryptAndVerifyDocument } from './documentEncryption.js';

export async function deliverAuthorizedDocument({
  document,
  user,
  mode = 'download', // 'view' | 'download'
  res,
  reqContext = {},
}) {
  let plainBuffer;
  try {
    const result = await decryptAndVerifyDocument(document);
    plainBuffer = result.plainBuffer;
  } catch (err) {
    document.lastIntegrityCheckAt = new Date();
    document.lastIntegrityValid = false;
    await document.save().catch(() => {});

    await assessAndRecordSecurityEvent({
      user,
      userId: user._id,
      workspaceId: document.workspace || null,
      boardId: document.board,
      action: 'document.delivery.integrity_failure',
      resourceType: 'SecurityDocument',
      resourceId: document.documentId,
      outcome: 'error',
      signals: ['DOCUMENT_INTEGRITY_FAILURE'],
      reqContext,
      details: { error: err.message, mode },
      incidentCategory: 'document_integrity_failure',
      incidentTitle: `Tampered or corrupted document blocked: ${document.originalFilename}`,
    });

    throw new AppError(
      'Document failed integrity verification and was blocked from delivery',
      500
    );
  }

  document.lastIntegrityCheckAt = new Date();
  document.lastIntegrityValid = true;
  document.lastAccessedAt = new Date();
  document.downloadCount = (document.downloadCount || 0) + 1;
  await document.save();

  const disposition = mode === 'view' ? 'inline' : 'attachment';
  const headers = getDocumentSecurityHeaders({
    disposition,
    filename: document.originalFilename,
  });

  for (const [k, v] of Object.entries(headers)) {
    res.setHeader(k, v);
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Length', String(plainBuffer.length));

  if (mode === 'view') {
    const watermarkMeta = `TaskBoard Confidential | User:${user.username || user._id} | Doc:${
      document.documentId
    } | Viewed:${new Date().toISOString()}`;
    res.setHeader('X-Document-Watermark', watermarkMeta);
  }

  await assessAndRecordSecurityEvent({
    user,
    userId: user._id,
    workspaceId: document.workspace || null,
    boardId: document.board,
    action: mode === 'view' ? 'document.viewed' : 'document.downloaded',
    resourceType: 'SecurityDocument',
    resourceId: document.documentId,
    outcome: 'success',
    signals: [],
    signalType: 'doc_download',
    reqContext,
    details: {
      filename: document.originalFilename,
      version: document.documentVersion,
      fileSize: document.fileSize,
    },
  });

  return res.status(200).send(plainBuffer);
}

export default {
  deliverAuthorizedDocument,
};
