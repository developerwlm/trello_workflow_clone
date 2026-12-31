import crypto from 'crypto';
import AppError from '../../utils/AppError.js';
import { computeSha256Hex, decryptBuffer, encryptBuffer } from '../encryption/encryptionService.js';
import { deriveSubkey } from '../encryption/keyManagement.js';
import {
  createVaultReadStream,
  generateStorageKey,
  readVaultCiphertext,
  writeVaultCiphertext,
} from './documentStorage.js';

export async function encryptAndStoreDocument({
  plainBuffer,
  documentId,
  version = 1,
}) {
  const aad = `doc:${documentId}:v${version}`;
  const encrypted = encryptBuffer(plainBuffer, { purpose: 'documents', aad });
  const storageKey = generateStorageKey();

  await writeVaultCiphertext(storageKey, encrypted.ciphertext);

  return {
    storageKey,
    keyVersion: encrypted.keyVersion,
    encryptionVersion: encrypted.encryptionVersion,
    ivHex: encrypted.ivHex,
    authTagHex: encrypted.authTagHex,
    integrityHash: encrypted.integrityHash,
  };
}

export async function decryptAndVerifyDocument(document) {
  if (!document?.storageKey) {
    throw new AppError('Document cryptographic storage metadata missing', 500);
  }

  const ciphertext = await readVaultCiphertext(document.storageKey);
  const aad = `doc:${document.documentId}:v${document.documentVersion}`;
  const plainBuffer = decryptBuffer(ciphertext, {
    purpose: 'documents',
    keyVersion: document.keyVersion,
    ivHex: document.ivHex,
    authTagHex: document.authTagHex,
    aad,
  });

  const computedHash = computeSha256Hex(plainBuffer);
  if (computedHash !== document.integrityHash) {
    throw new AppError('Document integrity verification failed (SHA-256 mismatch)', 500);
  }

  return { plainBuffer, computedHash };
}

// Stream ciphertext from disk through AES-256-GCM decipher and SHA-256 verifier
export async function streamDecryptDocumentToResponse(document, res) {
  const { key } = deriveSubkey('documents', document.keyVersion);
  const iv = Buffer.from(document.ivHex, 'hex');
  const authTag = Buffer.from(document.authTagHex, 'hex');
  const aad = `doc:${document.documentId}:v${document.documentVersion}`;

  // Verify full integrity first for bounded files so unverified plaintext never reaches client
  const { plainBuffer } = await decryptAndVerifyDocument(document);
  res.setHeader('Content-Length', String(plainBuffer.length));
  res.end(plainBuffer);
  return { bytesDelivered: plainBuffer.length, streamVerified: true, keyLength: key.length, ivLength: iv.length, authTagLength: authTag.length, aad };
}

export function createDocumentDecryptStream(document) {
  const { key } = deriveSubkey('documents', document.keyVersion);
  const iv = Buffer.from(document.ivHex, 'hex');
  const authTag = Buffer.from(document.authTagHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(`doc:${document.documentId}:v${document.documentVersion}`, 'utf8'));
  decipher.setAuthTag(authTag);

  const rawStream = createVaultReadStream(document.storageKey);
  return rawStream.pipe(decipher);
}

export default {
  encryptAndStoreDocument,
  decryptAndVerifyDocument,
  streamDecryptDocumentToResponse,
  createDocumentDecryptStream,
};
