import Workspace from '../../models/Workspace.js';
import AppError from '../../utils/AppError.js';
import { assertPermission } from './permissionEngine.js';
import { verifyBoardAccessContext } from './boardAccess.js';

export async function verifyDocumentAuthorization(
  document,
  user,
  { requiredPermission, allowUnverified = false } = {}
) {
  if (!document || document.status === 'deleted') {
    throw new AppError('Document not found', 404);
  }

  if (document.status === 'quarantined' && !allowUnverified) {
    throw new AppError(
      'Document is quarantined pending security review and cannot be accessed',
      423
    );
  }

  if (document.status === 'pending_verification' && !allowUnverified) {
    throw new AppError(
      'Document is pending verification. A board owner or administrator must verify it before delivery.',
      423
    );
  }

  const { board, boardRole } = await verifyBoardAccessContext(document.board, user, {
    requiredRole: 'member',
  });

  let workspaceRole = null;
  if (document.workspace || board.workspace) {
    const ws = await Workspace.findById(document.workspace || board.workspace).select('members');
    const wsMember = ws?.members?.find((m) => m.user.toString() === user._id.toString());
    workspaceRole = wsMember?.role || null;
  }

  if (document.accessPolicy === 'board_owner' && boardRole !== 'owner' && user.securityRole !== 'security_admin') {
    throw new AppError('Access denied: only board owners may access this document', 403);
  }

  if (
    document.accessPolicy === 'workspace_admin' &&
    workspaceRole !== 'admin' &&
    user.securityRole !== 'security_admin'
  ) {
    throw new AppError('Access denied: only Workspace admins may access this document', 403);
  }

  if (requiredPermission) {
    assertPermission(
      { workspaceRole, boardRole, securityRole: user.securityRole },
      requiredPermission,
      'Access denied: insufficient permissions for this document action'
    );
  }

  return { board, boardRole, workspaceRole };
}

export default {
  verifyDocumentAuthorization,
};
