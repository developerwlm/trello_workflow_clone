import mongoose from 'mongoose';
import Workspace from '../../models/Workspace.js';
import AppError from '../../utils/AppError.js';
import { assertPermission } from './permissionEngine.js';

// Note: import PERMISSIONS cleanly from rolePolicy if needed; re-export from rolePolicy below!
export async function verifyWorkspaceAccess(
  workspaceId,
  user,
  { requiredPermission = null, requireAdmin = false } = {}
) {
  if (!workspaceId || !mongoose.Types.ObjectId.isValid(workspaceId)) {
    throw new AppError('Invalid workspace identifier', 400);
  }

  const ws = await Workspace.findById(workspaceId)
    .populate('owner', 'name email username avatarUrl')
    .populate('members.user', 'name email username avatarUrl');

  if (!ws) {
    throw new AppError('Workspace not found', 404);
  }

  const uid = user._id.toString();
  const membership = (ws.members || []).find((m) => {
    const mid = m.user?._id ? m.user._id.toString() : m.user?.toString();
    return mid === uid;
  });

  if (!membership) {
    throw new AppError('You do not have access to this Workspace', 403);
  }

  if (requireAdmin && membership.role !== 'admin') {
    throw new AppError('Only Workspace admins can perform this action', 403);
  }

  if (requiredPermission) {
    assertPermission(
      { workspaceRole: membership.role, securityRole: user.securityRole },
      requiredPermission,
      'Access denied: insufficient Workspace permissions'
    );
  }

  return { workspace: ws, workspaceRole: membership.role };
}

export default {
  verifyWorkspaceAccess,
};
