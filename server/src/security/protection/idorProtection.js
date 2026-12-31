import mongoose from 'mongoose';
import AppError from '../../utils/AppError.js';

export function assertValidObjectId(value, label = 'identifier') {
  if (!value || !mongoose.Types.ObjectId.isValid(value)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
  return String(value);
}

export function assertResourceBelongsToBoard(resourceBoardId, targetBoardId, label = 'Resource') {
  if (!resourceBoardId || !targetBoardId || String(resourceBoardId) !== String(targetBoardId)) {
    throw new AppError(`${label} does not belong to the specified board`, 403);
  }
}

export default {
  assertValidObjectId,
  assertResourceBelongsToBoard,
};
