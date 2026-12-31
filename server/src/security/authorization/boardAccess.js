import mongoose from 'mongoose';
import Board from '../../models/Board.js';
import AppError from '../../utils/AppError.js';
import { assertPermission } from './permissionEngine.js';

export async function verifyBoardAccessContext(
  boardId,
  user,
  { requiredRole = 'member', requiredPermission = null } = {}
) {
  if (!boardId || !mongoose.Types.ObjectId.isValid(boardId)) {
    throw new AppError('Invalid board identifier', 400);
  }

  const board = await Board.findById(boardId);
  if (!board) {
    throw new AppError('Board not found', 404);
  }

  const uid = user._id.toString();
  const membership = (board.members || []).find((m) => m.user.toString() === uid);
  if (!membership) {
    throw new AppError('Access denied: you are not a member of this board', 403);
  }

  if (requiredRole === 'owner' && membership.role !== 'owner') {
    throw new AppError('Access denied: only board owners can perform this action', 403);
  }

  if (requiredPermission) {
    assertPermission(
      { boardRole: membership.role, securityRole: user.securityRole },
      requiredPermission,
      'Access denied: insufficient board permissions'
    );
  }

  return { board, boardRole: membership.role };
}

export default {
  verifyBoardAccessContext,
};
