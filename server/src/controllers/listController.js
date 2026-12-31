import AutomationLog from '../models/AutomationLog.js';
import Card from '../models/Card.js';
import Comment from '../models/Comment.js';
import List from '../models/List.js';
import Notification from '../models/Notification.js';
import logActivity from '../utils/activityLogger.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';
import {
  computeTargetPosition,
  getNextPosition,
  rebalancePositions,
} from '../utils/position.js';
import { purgeDocumentsByFilter } from '../security/documents/documentAccess.js';

export const getBoardLists = asyncHandler(async (req, res) => {
  const showArchived = req.query.archived === 'true';

  const lists = await List.find({
    board: req.board._id,
    isArchived: showArchived,
  }).sort({ position: 1, _id: 1 });

  res.status(200).json({
    success: true,
    lists,
  });
});

export const createList = asyncHandler(async (req, res) => {
  const { title } = req.body;
  const boardId = req.board._id;

  const existingLists = await List.find({ board: boardId, isArchived: false })
    .select('position')
    .sort({ position: 1, _id: 1 });

  const position = getNextPosition(existingLists);

  const list = await List.create({
    title,
    board: boardId,
    position,
  });

  await logActivity({
    board: boardId,
    actor: req.user._id,
    type: 'list.created',
    message: `${req.user.name} added list "${title}"`,
    meta: { listId: list._id },
  });

  res.status(201).json({
    success: true,
    list,
  });
});

export const updateList = asyncHandler(async (req, res) => {
  const list = req.list;
  const { title, color, isCollapsed, isArchived } = req.body;

  if (typeof title === 'string' && title !== list.title) {
    const previousTitle = list.title;
    list.title = title;
    await logActivity({
      board: list.board,
      actor: req.user._id,
      type: 'list.renamed',
      message: `${req.user.name} renamed list "${previousTitle}" to "${title}"`,
      meta: { listId: list._id },
    });
  }

  if (typeof color === 'string') {
    list.color = color;
  }

  if (typeof isCollapsed === 'boolean') {
    list.isCollapsed = isCollapsed;
  }

  if (typeof isArchived === 'boolean' && isArchived !== list.isArchived) {
    if (!isArchived) {
      // Restoring an archived list places it cleanly at the end of active lists
      const activeLists = await List.find({
        board: list.board,
        isArchived: false,
        _id: { $ne: list._id },
      })
        .select('position')
        .sort({ position: 1, _id: 1 });
      list.position = getNextPosition(activeLists);
    }

    list.isArchived = isArchived;
    await logActivity({
      board: list.board,
      actor: req.user._id,
      type: isArchived ? 'list.archived' : 'list.restored',
      message: `${req.user.name} ${isArchived ? 'archived' : 'restored'} list "${list.title}"`,
      meta: { listId: list._id },
    });
  }

  await list.save();

  res.status(200).json({
    success: true,
    list,
  });
});

export const reorderList = asyncHandler(async (req, res) => {
  const list = req.list;
  const { targetIndex } = req.body;

  if (list.isArchived) {
    throw new AppError('Cannot reorder an archived list', 400);
  }

  const activeLists = await List.find({
    board: list.board,
    isArchived: false,
  }).sort({ position: 1, _id: 1 });

  const siblings = activeLists.filter((item) => item._id.toString() !== list._id.toString());
  const clampedIndex = Math.max(0, Math.min(targetIndex, siblings.length));
  const { position, needsRebalance } = computeTargetPosition(siblings, clampedIndex);

  let finalLists;
  let updatedList;

  if (needsRebalance) {
    const orderedIds = [
      ...siblings.slice(0, clampedIndex).map((item) => item._id),
      list._id,
      ...siblings.slice(clampedIndex).map((item) => item._id),
    ];
    finalLists = await rebalancePositions(
      List,
      { board: list.board, isArchived: false },
      orderedIds
    );
    updatedList = finalLists.find((item) => item._id.toString() === list._id.toString());
  } else {
    list.position = position;
    await list.save();
    updatedList = list;
    finalLists = [
      ...siblings.slice(0, clampedIndex),
      list,
      ...siblings.slice(clampedIndex),
    ];
  }

  res.status(200).json({
    success: true,
    list: updatedList,
    lists: finalLists,
    rebalanced: needsRebalance,
  });
});

export const deleteList = asyncHandler(async (req, res) => {
  const list = req.list;

  const listCards = await Card.find({ list: list._id }).select('_id');
  const cardIds = listCards.map((c) => c._id);

  if (cardIds.length > 0) {
    await Promise.all([
      Comment.deleteMany({ card: { $in: cardIds } }),
      AutomationLog.deleteMany({ card: { $in: cardIds } }),
      Notification.deleteMany({ card: { $in: cardIds } }),
      purgeDocumentsByFilter({ card: { $in: cardIds } }),
      Card.deleteMany({ list: list._id }),
    ]);
  }

  await List.deleteOne({ _id: list._id });

  await logActivity({
    board: list.board,
    actor: req.user._id,
    type: 'list.deleted',
    message: `${req.user.name} deleted list "${list.title}"`,
  });

  res.status(200).json({
    success: true,
    message: 'List deleted',
  });
});

export const sortListCards = asyncHandler(async (req, res) => {
  const list = req.list;
  const { sortBy } = req.body;

  if (list.isArchived) {
    throw new AppError('Cannot sort cards in an archived list', 400);
  }

  const listCards = await Card.find({ list: list._id, isArchived: false }).sort({
    position: 1,
    _id: 1,
  });

  if (listCards.length >= 2) {
    listCards.sort((a, b) => {
      if (sortBy === 'created_desc') {
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      }
      if (sortBy === 'created_asc') {
        return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
      }
      if (sortBy === 'title_asc') {
        return (a.title || '').localeCompare(b.title || '');
      }
      const da = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      const db = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
      return da - db;
    });

    await rebalancePositions(
      Card,
      { list: list._id, isArchived: false },
      listCards.map((c) => c._id)
    );
  }

  const sortedCards = await Card.find({ list: list._id, isArchived: false })
    .populate('members', 'name email avatarUrl')
    .sort({ position: 1, _id: 1 });

  res.status(200).json({
    success: true,
    cards: sortedCards,
  });
});
