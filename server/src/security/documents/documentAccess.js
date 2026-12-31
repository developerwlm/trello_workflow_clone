import SecurityDocument from '../../models/SecurityDocument.js';
import AppError from '../../utils/AppError.js';
import { verifyDocumentAuthorization } from '../authorization/documentAccess.js';
import { deleteVaultCiphertext } from './documentStorage.js';

export async function purgeDocumentsByFilter(filter) {
  const docs = await SecurityDocument.find(filter).select('+storageKey +previousVersions');
  for (const doc of docs) {
    await deleteVaultCiphertext(doc.storageKey).catch(() => {});
    for (const prev of doc.previousVersions || []) {
      await deleteVaultCiphertext(prev.storageKey).catch(() => {});
    }
  }
  if (docs.length > 0) {
    await SecurityDocument.deleteMany({ _id: { $in: docs.map((d) => d._id) } });
  }
}

export async function loadAndAuthorizeDocument(
  documentId,
  user,
  { requiredPermission, allowUnverified = false, includeSecrets = false } = {}
) {
  let query = SecurityDocument.findOne({ documentId });
  if (includeSecrets) {
    query = query.select('+storageKey +ivHex +authTagHex +previousVersions');
  }
  const document = await query;
  if (!document || document.status === 'deleted') {
    throw new AppError('Document not found', 404);
  }

  const authz = await verifyDocumentAuthorization(document, user, {
    requiredPermission,
    allowUnverified,
  });

  return { document, ...authz };
}

export default {
  loadAndAuthorizeDocument,
};
