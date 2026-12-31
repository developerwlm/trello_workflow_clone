import mongoose from 'mongoose';
import Activity from '../models/Activity.js';
import AutomationLog from '../models/AutomationLog.js';
import Board from '../models/Board.js';
import Card from '../models/Card.js';
import Comment from '../models/Comment.js';
import List from '../models/List.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import logActivity from '../utils/activityLogger.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { runAutomationsForCard } from '../utils/automationRunner.js';
import { createNotification } from '../utils/notificationService.js';
import { isValidHttpUrl } from '../utils/urlValidator.js';
import { purgeDocumentsByFilter } from '../security/documents/documentAccess.js';
import {
  computeTargetPosition,
  getNextPosition,
  rebalancePositions,
} from '../utils/position.js';

async function loadPopulatedCard(cardId) {
  return Card.findById(cardId).populate('members', 'name email avatarUrl');
}

export const getBoardCards = asyncHandler(async (req, res) => {
  const showArchived = req.query.archived === 'true';

  const cards = await Card.find({
    board: req.board._id,
    isArchived: showArchived,
  })
    .populate('members', 'name email avatarUrl')
    .sort({ position: 1, _id: 1 });

  res.status(200).json({
    success: true,
    cards,
  });
});

export const getCardById = asyncHandler(async (req, res) => {
  const [card, comments, activities] = await Promise.all([
    loadPopulatedCard(req.card._id),
    Comment.find({ card: req.card._id })
      .populate('author', 'name email avatarUrl')
      .sort({ createdAt: -1 }),
    Activity.find({ card: req.card._id })
      .populate('actor', 'name email avatarUrl')
      .sort({ createdAt: -1 })
      .limit(50),
  ]);

  res.status(200).json({
    success: true,
    card,
    comments,
    activities,
  });
});

export const createCard = asyncHandler(async (req, res) => {
  const { listId, title, description = '', labels = [], coverColor = null, checklist = null } =
    req.body;

  if (!mongoose.Types.ObjectId.isValid(listId)) {
    throw new AppError('Invalid list identifier', 400);
  }

  const list = await List.findById(listId);
  if (!list) {
    throw new AppError('List not found', 404);
  }

  // Verify user belongs to the list's board
  const userId = req.user._id.toString();
  const board = await Board.findById(list.board);
  if (!board) {
    throw new AppError('Board not found', 404);
  }
  const membership = board.members.find((m) => m.user.toString() === userId);
  if (!membership) {
    throw new AppError('Access denied: you are not a member of this board', 403);
  }

  if (list.isArchived) {
    throw new AppError('Cannot add a card to an archived list', 400);
  }

  const existingCards = await Card.find({ list: list._id, isArchived: false })
    .select('position')
    .sort({ position: 1, _id: 1 });

  const position = getNextPosition(existingCards);

  const card = await Card.create({
    title,
    description,
    labels,
    coverColor,
    checklist,
    board: list.board,
    list: list._id,
    position,
  });

  await logActivity({
    board: list.board,
    card: card._id,
    actor: req.user._id,
    type: 'card.created',
    message: `${req.user.name} added this card to ${list.title}`,
    meta: { listId: list._id, listTitle: list.title },
  });

  const automationLogs = await runAutomationsForCard({
    board,
    card,
    list,
    event: 'card_created_in_list',
    actorId: req.user._id,
  });

  const populated = await loadPopulatedCard(card._id);

  res.status(201).json({
    success: true,
    card: populated,
    automationLogs,
  });
});

export const updateCard = asyncHandler(async (req, res) => {
  const card = req.card;
  const board = req.board;
  const {
    title,
    description,
    isCompleted,
    isArchived,
    dueDate,
    dueReminder,
    labels,
    coverColor,
    members,
  } = req.body;

  if (typeof title === 'string' && title !== card.title) {
    card.title = title;
    await logActivity({
      board: card.board,
      card: card._id,
      actor: req.user._id,
      type: 'card.updated',
      message: `${req.user.name} updated card title to "${title}"`,
    });
  }

  if (typeof description === 'string') {
    card.description = description;
  }

  if (typeof isCompleted === 'boolean' && isCompleted !== card.isCompleted) {
    card.isCompleted = isCompleted;
    await logActivity({
      board: card.board,
      card: card._id,
      actor: req.user._id,
      type: 'card.updated',
      message: `${req.user.name} marked this card ${isCompleted ? 'complete' : 'incomplete'}`,
    });
  }

  if (typeof isArchived === 'boolean' && isArchived !== card.isArchived) {
    if (!isArchived) {
      const targetList = await List.findById(card.list);
      if (targetList?.isArchived) {
        targetList.isArchived = false;
        await targetList.save();
      }
      const existing = await Card.find({
        list: card.list,
        isArchived: false,
        _id: { $ne: card._id },
      }).select('position');
      card.position = getNextPosition(existing);
    }

    card.isArchived = isArchived;
    await logActivity({
      board: card.board,
      card: card._id,
      actor: req.user._id,
      type: isArchived ? 'card.archived' : 'card.restored',
      message: `${req.user.name} ${isArchived ? 'archived' : 'sent'} this card ${
        isArchived ? '' : 'to the board'
      }`.trim(),
    });
  }

  if (dueDate !== undefined) {
    if (dueDate === null) {
      card.dueDate = null;
      await logActivity({
        board: card.board,
        card: card._id,
        actor: req.user._id,
        type: 'card.updated',
        message: `${req.user.name} removed the due date`,
      });
    } else {
      const parsedDate = new Date(dueDate);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new AppError('Invalid due date provided', 400);
      }
      card.dueDate = parsedDate;
      await logActivity({
        board: card.board,
        card: card._id,
        actor: req.user._id,
        type: 'card.updated',
        message: `${req.user.name} set due date to ${parsedDate.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        })}`,
      });
    }
  }

  if (typeof dueReminder === 'string') {
    card.dueReminder = dueReminder;
  }

  if (Array.isArray(labels)) {
    card.labels = labels;
  }

  if (coverColor !== undefined) {
    card.coverColor = coverColor;
  }

    let addedMemberIds = [];
    if (Array.isArray(members)) {
    const boardMemberIds = new Set(board.members.map((m) => m.user.toString()));
    const prevIds = new Set((card.members || []).map((id) => id.toString()));
    const uniqueValidMembers = [];
    for (const memberId of members) {
      if (!mongoose.Types.ObjectId.isValid(memberId) || !boardMemberIds.has(memberId)) {
        throw new AppError('All assigned members must belong to this board', 400);
      }
      if (!uniqueValidMembers.includes(memberId)) {
        uniqueValidMembers.push(memberId);
      }
    }

    const addedIds = uniqueValidMembers.filter((id) => !prevIds.has(id));
    addedMemberIds = addedIds;
    const removedIds = [...prevIds].filter((id) => !uniqueValidMembers.includes(id));

    card.members = uniqueValidMembers;

    if (addedIds.length > 0 || removedIds.length > 0) {
      const targetUsers = await User.find({
        _id: { $in: [...addedIds, ...removedIds] },
      }).select('name');
      const nameMap = new Map(targetUsers.map((u) => [u._id.toString(), u.name]));

      for (const id of addedIds) {
        await logActivity({
          board: card.board,
          card: card._id,
          actor: req.user._id,
          type: 'member.assigned',
          message: `${req.user.name} assigned ${nameMap.get(id) || 'a member'} to this card`,
          meta: { memberId: id },
        });
        if (id !== req.user._id.toString()) {
          await createNotification({
            recipient: id,
            actor: req.user._id,
            board: card.board,
            card: card._id,
            type: 'assignment',
            message: `${req.user.name} assigned you to "${card.title}"`,
          });
        }
      }
      for (const id of removedIds) {
        await logActivity({
          board: card.board,
          card: card._id,
          actor: req.user._id,
          type: 'member.unassigned',
          message: `${req.user.name} removed ${nameMap.get(id) || 'a member'} from this card`,
          meta: { memberId: id },
        });
      }
    }
  }

  await card.save();

  if (addedMemberIds.length > 0) {
    const listDoc = await List.findById(card.list);
    await runAutomationsForCard({
      board,
      card,
      list: listDoc,
      event: 'card_added_to_member',
      actorId: req.user._id,
    });
  }

  const populated = await loadPopulatedCard(card._id);

  res.status(200).json({
    success: true,
    card: populated,
  });
});

export const moveCard = asyncHandler(async (req, res) => {
  const card = req.card;
  const { targetListId, targetIndex } = req.body;

  if (card.isArchived) {
    throw new AppError('Cannot move an archived card. Restore it first.', 400);
  }

  if (!mongoose.Types.ObjectId.isValid(targetListId)) {
    throw new AppError('Invalid target list identifier', 400);
  }

  const targetList = await List.findById(targetListId);
  if (!targetList) {
    throw new AppError('Target list not found', 404);
  }

  if (targetList.board.toString() !== card.board.toString()) {
    throw new AppError('Cannot move card to a list on another board', 400);
  }

  if (targetList.isArchived) {
    throw new AppError('Cannot move card into an archived list', 400);
  }

  const sourceListId = card.list.toString();
  const isCrossList = sourceListId !== targetListId;
  const sourceList = isCrossList ? await List.findById(sourceListId) : targetList;

  const targetCards = await Card.find({
    list: targetList._id,
    isArchived: false,
  }).sort({ position: 1, _id: 1 });

  const siblings = targetCards.filter((item) => item._id.toString() !== card._id.toString());
  const clampedIndex = Math.max(0, Math.min(targetIndex, siblings.length));
  const { position, needsRebalance } = computeTargetPosition(siblings, clampedIndex);

  card.list = targetList._id;

  let rebalanced = false;
  if (needsRebalance) {
    card.position = position;
    await card.save();

    const orderedIds = [
      ...siblings.slice(0, clampedIndex).map((item) => item._id),
      card._id,
      ...siblings.slice(clampedIndex).map((item) => item._id),
    ];
    await rebalancePositions(
      Card,
      { list: targetList._id, isArchived: false },
      orderedIds
    );
    rebalanced = true;
  } else {
    card.position = position;
    await card.save();
  }

  let automationLogs = [];
  if (isCrossList && sourceList) {
    await logActivity({
      board: card.board,
      card: card._id,
      actor: req.user._id,
      type: 'card.moved',
      message: `${req.user.name} moved this card from ${sourceList.title} to ${targetList.title}`,
      meta: {
        fromListId: sourceList._id,
        fromListTitle: sourceList.title,
        toListId: targetList._id,
        toListTitle: targetList.title,
      },
    });

    automationLogs = await runAutomationsForCard({
      board: req.board,
      card,
      list: targetList,
      event: 'card_moved_to_list',
      actorId: req.user._id,
    });
  }

  const [populatedCard, listCards] = await Promise.all([
    loadPopulatedCard(card._id),
    Card.find({ list: targetList._id, isArchived: false })
      .populate('members', 'name email avatarUrl')
      .sort({ position: 1, _id: 1 }),
  ]);

  res.status(200).json({
    success: true,
    card: populatedCard,
    listCards,
    rebalanced,
    automationLogs,
  });
});

export const deleteCard = asyncHandler(async (req, res) => {
  const card = req.card;
  const cardId = card._id;

  await Promise.all([
    Comment.deleteMany({ card: cardId }),
    AutomationLog.deleteMany({ card: cardId }),
    Notification.deleteMany({ card: cardId }),
    purgeDocumentsByFilter({ card: cardId }),
  ]);

  await Card.deleteOne({ _id: cardId });

  await logActivity({
    board: card.board,
    actor: req.user._id,
    type: 'card.deleted',
    message: `${req.user.name} deleted card "${card.title}"`,
  });

  res.status(200).json({
    success: true,
    message: 'Card deleted permanently',
  });
});

export const createChecklist = asyncHandler(async (req, res) => {
  const card = req.card;
  const { title } = req.body;

  card.checklist = {
    title,
    items: card.checklist?.items || [],
  };
  await card.save();

  await logActivity({
    board: card.board,
    card: card._id,
    actor: req.user._id,
    type: 'checklist.created',
    message: `${req.user.name} added checklist "${title}"`,
  });

  const populated = await loadPopulatedCard(card._id);
  res.status(201).json({ success: true, card: populated });
});

export const deleteChecklist = asyncHandler(async (req, res) => {
  const card = req.card;
  const prevTitle = card.checklist?.title || 'Checklist';
  card.checklist = null;
  await card.save();

  await logActivity({
    board: card.board,
    card: card._id,
    actor: req.user._id,
    type: 'checklist.deleted',
    message: `${req.user.name} removed checklist "${prevTitle}"`,
  });

  const populated = await loadPopulatedCard(card._id);
  res.status(200).json({ success: true, card: populated });
});

export const addChecklistItem = asyncHandler(async (req, res) => {
  const card = req.card;
  const { text } = req.body;

  if (!card.checklist) {
    card.checklist = { title: 'Checklist', items: [] };
  }
  card.checklist.items.push({ text, completed: false });
  await card.save();

  const populated = await loadPopulatedCard(card._id);
  res.status(201).json({ success: true, card: populated });
});

export const updateChecklistItem = asyncHandler(async (req, res) => {
  const card = req.card;
  const { itemId } = req.params;
  const { text, completed } = req.body;

  if (!card.checklist) {
    throw new AppError('Card does not have a checklist', 404);
  }

  const item = card.checklist.items.id(itemId);
  if (!item) {
    throw new AppError('Checklist item not found', 404);
  }

  if (typeof text === 'string') {
    item.text = text;
  }

  let justCompletedChecklist = false;
  if (typeof completed === 'boolean') {
    const wasAllComplete =
      card.checklist.items.length > 0 && card.checklist.items.every((i) => i.completed);
    item.completed = completed;
    const isNowAllComplete =
      card.checklist.items.length > 0 && card.checklist.items.every((i) => i.completed);
    justCompletedChecklist = !wasAllComplete && isNowAllComplete;
  }

  await card.save();

  if (justCompletedChecklist) {
    await logActivity({
      board: card.board,
      card: card._id,
      actor: req.user._id,
      type: 'checklist.completed',
      message: `${req.user.name} completed "${card.checklist.title}" on this card`,
    });
  }

  const populated = await loadPopulatedCard(card._id);
  res.status(200).json({ success: true, card: populated });
});

export const deleteChecklistItem = asyncHandler(async (req, res) => {
  const card = req.card;
  const { itemId } = req.params;

  if (!card.checklist) {
    throw new AppError('Card does not have a checklist', 404);
  }

  const item = card.checklist.items.id(itemId);
  if (!item) {
    throw new AppError('Checklist item not found', 404);
  }

  item.deleteOne();
  await card.save();

  const populated = await loadPopulatedCard(card._id);
  res.status(200).json({ success: true, card: populated });
});

export const addAttachment = asyncHandler(async (req, res) => {
  const card = req.card;
  const { url, title } = req.body;

  if (!isValidHttpUrl(url)) {
    throw new AppError('Attachment URL must be a valid http or https link', 400);
  }

  const cleanUrl = url.trim();
  let cleanTitle = typeof title === 'string' ? title.trim() : '';
  if (!cleanTitle) {
    try {
      const parsed = new URL(cleanUrl);
      cleanTitle = `${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`;
    } catch {
      cleanTitle = cleanUrl;
    }
  }

  card.attachments.push({
    title: cleanTitle.slice(0, 200),
    url: cleanUrl,
    createdAt: new Date(),
  });
  await card.save();

  await logActivity({
    board: card.board,
    card: card._id,
    actor: req.user._id,
    type: 'attachment.added',
    message: `${req.user.name} attached ${cleanTitle} to this card`,
  });

  const populated = await loadPopulatedCard(card._id);
  res.status(201).json({ success: true, card: populated });
});

export const deleteAttachment = asyncHandler(async (req, res) => {
  const card = req.card;
  const { attachmentId } = req.params;

  const attachment = card.attachments.id(attachmentId);
  if (!attachment) {
    throw new AppError('Attachment not found', 404);
  }

  const removedTitle = attachment.title || attachment.url;
  attachment.deleteOne();
  await card.save();

  await logActivity({
    board: card.board,
    card: card._id,
    actor: req.user._id,
    type: 'attachment.removed',
    message: `${req.user.name} removed attachment "${removedTitle}"`,
  });

  const populated = await loadPopulatedCard(card._id);
  res.status(200).json({ success: true, card: populated });
});
