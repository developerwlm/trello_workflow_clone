import { maskEmail } from '../encryption/dataMasking.js';

export const SENSITIVE_USER_FIELDS = Object.freeze([
  'email',
  'bio',
  'passwordHash',
  'resetPasswordTokenHash',
  'resetPasswordExpiresAt',
  'refreshTokenHashes',
  'mfa',
]);

export function formatCollaboratorSummary(userDoc, { canViewUnmasked = false } = {}) {
  if (!userDoc) return null;
  const plain = userDoc.toObject ? userDoc.toObject() : { ...userDoc };
  const rawEmail = plain.email || '';

  return {
    _id: plain._id,
    name: plain.name || '',
    username: plain.username || '',
    avatarUrl: plain.avatarUrl || '',
    email: canViewUnmasked ? rawEmail : maskEmail(rawEmail),
    emailMasked: !canViewUnmasked,
  };
}

export default {
  SENSITIVE_USER_FIELDS,
  formatCollaboratorSummary,
};
