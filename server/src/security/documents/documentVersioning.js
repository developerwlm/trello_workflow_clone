import { encryptAndStoreDocument } from './documentEncryption.js';

export async function createNewDocumentVersion({
  document,
  plainBuffer,
  originalFilename,
  fileSize,
  suspiciousSignals = [],
  actor,
}) {
  const nextVersion = (document.documentVersion || 1) + 1;

  // Preserve immutable metadata & ciphertext key pointer for previous version
  document.previousVersions.push({
    version: document.documentVersion,
    storageKey: document.storageKey,
    keyVersion: document.keyVersion,
    ivHex: document.ivHex,
    authTagHex: document.authTagHex,
    integrityHash: document.integrityHash,
    fileSize: document.fileSize,
    originalFilename: document.originalFilename,
    replacedBy: actor._id,
    replacedAt: new Date(),
  });

  const stored = await encryptAndStoreDocument({
    plainBuffer,
    documentId: document.documentId,
    version: nextVersion,
  });

  document.storageKey = stored.storageKey;
  document.keyVersion = stored.keyVersion;
  document.encryptionVersion = stored.encryptionVersion;
  document.ivHex = stored.ivHex;
  document.authTagHex = stored.authTagHex;
  document.integrityHash = stored.integrityHash;
  document.originalFilename = originalFilename;
  document.fileSize = fileSize;
  document.documentVersion = nextVersion;
  document.suspiciousSignals = suspiciousSignals;
  document.status = suspiciousSignals.length > 0 ? 'quarantined' : 'pending_verification';
  document.quarantineReason =
    suspiciousSignals.length > 0
      ? `Suspicious PDF actions detected: ${suspiciousSignals.join(', ')}`
      : '';
  document.verifiedBy = null;
  document.verifiedAt = null;
  document.lastIntegrityCheckAt = new Date();
  document.lastIntegrityValid = true;

  await document.save();
  return document;
}

export default {
  createNewDocumentVersion,
};
