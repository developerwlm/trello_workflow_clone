import User from '../../models/User.js';
import SecurityDocument from '../../models/SecurityDocument.js';
import { decryptString, encryptString, isEncryptedEnvelope } from './encryptionService.js';
import { getActiveKeyVersion } from './keyManagement.js';

export function getEnvelopeKeyVersion(envelope) {
  if (!isEncryptedEnvelope(envelope)) return null;
  const parts = envelope.split(':');
  return parts[2] || null;
}

export function reEncryptEnvelope(envelope, { purpose = 'fields', aad = '', targetKeyVersion = null } = {}) {
  const nextVersion = targetKeyVersion || getActiveKeyVersion();
  if (!isEncryptedEnvelope(envelope)) {
    return {
      rotated: false,
      value: envelope,
    };
  }
  const currentVersion = getEnvelopeKeyVersion(envelope);
  if (currentVersion === nextVersion) {
    return {
      rotated: false,
      value: envelope,
    };
  }

  // Decrypt first to verify authenticity before re-encrypting under the target key version
  const plaintext = decryptString(envelope, { purpose, aad });
  const nextEnvelope = encryptString(plaintext, {
    purpose,
    aad,
    keyVersion: nextVersion,
  });

  // Verify round-trip decryption under target key before returning
  const verified = decryptString(nextEnvelope, { purpose, aad });
  if (verified !== plaintext) {
    throw new Error('Encryption rotation verification check failed');
  }

  return {
    rotated: true,
    value: nextEnvelope,
  };
}

export async function rotateProtectedFieldBatch({
  targetKeyVersion = null,
  dryRun = true,
  limit = 100,
} = {}) {
  const nextVersion = targetKeyVersion || getActiveKeyVersion();
  const users = await User.find({
    'mfa.secretEncrypted': { $exists: true, $ne: '' },
  })
    .select('_id mfa.secretEncrypted')
    .limit(limit);

  let inspectedUsers = 0;
  let rotatedUsers = 0;
  const errors = [];

  for (const user of users) {
    inspectedUsers += 1;
    const current = user.mfa?.secretEncrypted;
    if (!current || !isEncryptedEnvelope(current)) continue;

    try {
      const result = reEncryptEnvelope(current, {
        purpose: 'fields',
        aad: `mfa:${user._id.toString()}`,
        targetKeyVersion: nextVersion,
      });
      if (result.rotated) {
        rotatedUsers += 1;
        if (!dryRun) {
          user.mfa.secretEncrypted = result.value;
          user.encryptionVersion = Number(nextVersion.replace(/\D/g, '')) || user.encryptionVersion || 1;
          await user.save();
        }
      }
    } catch (err) {
      errors.push({ userId: user._id.toString(), message: err.message });
    }
  }

  const docsCount = await SecurityDocument.countDocuments({ status: { $ne: 'deleted' } });

  return {
    dryRun,
    targetKeyVersion: nextVersion,
    inspectedUsers,
    rotatedUsers,
    activeDocumentsInVault: docsCount,
    errors,
  };
}

export default {
  getEnvelopeKeyVersion,
  reEncryptEnvelope,
  rotateProtectedFieldBatch,
};
