import mongoose from 'mongoose';
import AutomationRule from '../models/AutomationRule.js';
import Board from '../models/Board.js';
import Card from '../models/Card.js';
import Comment from '../models/Comment.js';
import List from '../models/List.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';

async function verifyBoardMembership(req, boardId, requiredRole = 'member') {
  if (!boardId || !mongoose.Types.ObjectId.isValid(boardId)) {
    throw new AppError('Invalid board identifier', 400);
  }

  const board = await Board.findById(boardId);
  if (!board) {
    throw new AppError('Board not found', 404);
  }

  const userId = req.user._id.toString();
  const membership = board.members.find((m) => m.user.toString() === userId);

  if (!membership) {
    throw new AppError('Access denied: you are not a member of this board', 403);
  }

  if (requiredRole === 'owner' && membership.role !== 'owner') {
    throw new AppError('Access denied: only board owners can perform this action', 403);
  }

  req.board = board;
  req.boardRole = membership.role;
  return board;
}

export function requireBoardAccess(requiredRole = 'member', getBoardId = null) {
  return asyncHandler(async (req, _res, next) => {
    const boardId = getBoardId
      ? getBoardId(req)
      : req.params.boardId || req.params.id || req.body?.boardId;

    await verifyBoardMembership(req, boardId, requiredRole);
    next();
  });
}

export function requireListAccess(requiredRole = 'member') {
  return asyncHandler(async (req, _res, next) => {
    const listId = req.params.id || req.params.listId;
    if (!listId || !mongoose.Types.ObjectId.isValid(listId)) {
      throw new AppError('Invalid list identifier', 400);
    }

    const list = await List.findById(listId);
    if (!list) {
      throw new AppError('List not found', 404);
    }

    req.list = list;
    await verifyBoardMembership(req, list.board, requiredRole);
    next();
  });
}

export function requireCardAccess(requiredRole = 'member') {
  return asyncHandler(async (req, _res, next) => {
    const cardId = req.params.id || req.params.cardId;
    if (!cardId || !mongoose.Types.ObjectId.isValid(cardId)) {
      throw new AppError('Invalid card identifier', 400);
    }

    const card = await Card.findById(cardId);
    if (!card) {
      throw new AppError('Card not found', 404);
    }

    req.card = card;
    await verifyBoardMembership(req, card.board, requiredRole);
    next();
  });
}

export function requireCommentAccess() {
  return asyncHandler(async (req, _res, next) => {
    const commentId = req.params.id || req.params.commentId;
    if (!commentId || !mongoose.Types.ObjectId.isValid(commentId)) {
      throw new AppError('Invalid comment identifier', 400);
    }

    const comment = await Comment.findById(commentId);
    if (!comment) {
      throw new AppError('Comment not found', 404);
    }

    req.comment = comment;
    await verifyBoardMembership(req, comment.board, 'member');
    next();
  });
}

export function requireAutomationAccess(requiredRole = 'member') {
  return asyncHandler(async (req, _res, next) => {
    const ruleId = req.params.id || req.params.ruleId;
    if (!ruleId || !mongoose.Types.ObjectId.isValid(ruleId)) {
      throw new AppError('Invalid automation rule identifier', 400);
    }

    const rule = await AutomationRule.findById(ruleId);
    if (!rule) {
      throw new AppError('Automation rule not found', 404);
    }

    req.automationRule = rule;
    await verifyBoardMembership(req, rule.board, requiredRole);
    next();
  });
}
