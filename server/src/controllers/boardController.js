import mongoose from 'mongoose';
import Activity from '../models/Activity.js';
import AutomationLog from '../models/AutomationLog.js';
import AutomationRule from '../models/AutomationRule.js';
import Board from '../models/Board.js';
import Card from '../models/Card.js';
import Comment from '../models/Comment.js';
import List from '../models/List.js';
import Notification from '../models/Notification.js';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import logActivity from '../utils/activityLogger.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { createNotification } from '../utils/notificationService.js';
import { ensurePersonalWorkspace } from '../utils/workspaceHelper.js';
import { recordSecurityAudit } from '../security/audit/auditLogger.js';
import { purgeDocumentsByFilter } from '../security/documents/documentAccess.js';

function formatBoardForUser(boardDoc, userId) {
  const board = boardDoc.toObject ? boardDoc.toObject() : { ...boardDoc };
  const uid = userId.toString();

  const myEntry = (board.members || []).find((m) => {
    const memberId = m.user?._id ? m.user._id.toString() : m.user?.toString();
    return memberId === uid;
  });

  const isStarred = (board.starredBy || []).some((id) => id.toString() === uid);
  const viewedEntry = (board.lastViewedBy || []).find(
    (v) => v.user?.toString() === uid
  );

  delete board.lastViewedBy;

  return {
    ...board,
    myRole: myEntry?.role || 'member',
    isStarred,
    lastViewedAt: viewedEntry?.viewedAt || null,
  };
}

async function loadPopulatedBoard(boardId) {
  return Board.findById(boardId)
    .populate('owner', 'name email username avatarUrl')
    .populate('members.user', 'name email username avatarUrl')
    .populate('workspace', 'name shortName visibility');
}

export const listBoards = asyncHandler(async (req, res) => {
  const showArchived = req.query.archived === 'true';
  const search = typeof req.query.q === 'string' ? req.query.q.trim() : '';

  const filter = {
    'members.user': req.user._id,
    isArchived: showArchived,
  };

  if (search) {
    filter.title = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  }

  const boards = await Board.find(filter)
    .populate('owner', 'name email username avatarUrl')
    .populate('members.user', 'name email username avatarUrl')
    .populate('workspace', 'name shortName visibility')
    .sort({ updatedAt: -1 });

  const formatted = boards.map((b) => formatBoardForUser(b, req.user._id));

  res.status(200).json({
    success: true,
    boards: formatted,
  });
});

export const searchBoardsAndCards = asyncHandler(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const boardFilter = {
    'members.user': req.user._id,
    isArchived: false,
  };

  const memberBoards = await Board.find(boardFilter)
    .populate('workspace', 'name shortName')
    .sort({ updatedAt: -1 });

  const memberBoardIds = memberBoards.map((b) => b._id);

  const matchingBoards = q
    ? memberBoards
        .filter((b) => new RegExp(escaped, 'i').test(b.title))
        .slice(0, 6)
    : memberBoards.slice(0, 6);

  const matchingCards =
    q && memberBoardIds.length > 0
      ? await Card.find({
          board: { $in: memberBoardIds },
          isArchived: false,
          title: { $regex: escaped, $options: 'i' },
        })
          .populate('board', 'title background')
          .populate('list', 'title')
          .sort({ updatedAt: -1 })
          .limit(8)
      : [];

  res.status(200).json({
    success: true,
    boards: matchingBoards.map((b) => formatBoardForUser(b, req.user._id)),
    cards: matchingCards,
  });
});

const BOARD_TEMPLATE_PRESETS = {
  crm_workflow: [
    { title: 'Project Requirements', color: 'purple' },
    { title: 'Product Backlog', color: 'gray' },
    { title: 'To Do', color: 'blue' },
    { title: 'In Progress', color: 'yellow' },
    { title: 'Code Review', color: 'orange' },
    { title: 'Testing', color: 'teal' },
    { title: 'Bug Fixing', color: 'red' },
    { title: 'Completed', color: 'green' },
    { title: 'On Hold', color: 'default' },
  ],
  personal_tracker: [
    { title: 'Inbox / Guide', color: 'purple' },
    { title: 'Today', color: 'yellow' },
    { title: 'This Week', color: 'green' },
    { title: 'Later', color: 'gray' },
  ],
  sprint_kanban: [
    { title: 'Backlog', color: 'gray' },
    { title: 'To Do', color: 'blue' },
    { title: 'In Progress', color: 'yellow' },
    { title: 'Done', color: 'green' },
  ],
  white_template: [
    { title: 'To Do', color: 'default' },
    { title: 'In Progress', color: 'blue' },
    { title: 'Done', color: 'green' },
  ],
  sandal_template: [
    { title: 'To Do', color: 'default' },
    { title: 'In Progress', color: 'yellow' },
    { title: 'Done', color: 'green' },
  ],
};

const TEMPLATE_DEFAULT_BACKGROUNDS = {
  white_template: '#FFFFFF',
  sandal_template: 'linear-gradient(135deg, #FAF3E8 0%, #EBD7BC 100%)',
};

export const createBoard = asyncHandler(async (req, res) => {
  const { title, background, template = 'blank', visibility = 'workspace', workspaceId } = req.body;

  let resolvedWorkspaceId = null;
  if (workspaceId) {
    if (!mongoose.Types.ObjectId.isValid(workspaceId)) {
      throw new AppError('Invalid workspace identifier', 400);
    }
    const ws = await Workspace.findById(workspaceId);
    if (!ws) {
      throw new AppError('Workspace not found', 404);
    }
    const member = ws.members.find((m) => m.user.toString() === req.user._id.toString());
    if (!member) {
      throw new AppError('You do not belong to that Workspace', 403);
    }
    if (ws.settings?.boardCreationRestriction === 'admin_only' && member.role !== 'admin') {
      throw new AppError('Only Workspace admins can create new boards', 403);
    }
    resolvedWorkspaceId = ws._id;
  } else {
    const existingWs = await ensurePersonalWorkspace(req.user);
    const member = existingWs.members.find(
      (m) => m.user.toString() === req.user._id.toString()
    );
    if (existingWs.settings?.boardCreationRestriction === 'admin_only' && member?.role !== 'admin') {
      throw new AppError('Only Workspace admins can create new boards', 403);
    }
    resolvedWorkspaceId = existingWs._id;
  }

  const resolvedBackground = background || TEMPLATE_DEFAULT_BACKGROUNDS[template] || undefined;

  const board = await Board.create({
    title,
    background: resolvedBackground,
    visibility,
    workspace: resolvedWorkspaceId,
    owner: req.user._id,
    members: [{ user: req.user._id, role: 'owner', joinedAt: new Date() }],
    lastViewedBy: [{ user: req.user._id, viewedAt: new Date() }],
  });

  const templateLists = BOARD_TEMPLATE_PRESETS[template];
  if (Array.isArray(templateLists) && templateLists.length > 0) {
    const createdLists = await List.insertMany(
      templateLists.map((item, idx) => ({
        title: item.title,
        color: item.color || 'default',
        board: board._id,
        position: (idx + 1) * 1000,
      }))
    );

    if (template === 'personal_tracker' && createdLists[0]) {
      await Card.create([
        {
          title: 'Getting Started: Add tasks to Today, This Week, or Later',
          description: 'Drag cards between lists or click any card to add labels, checklists, and due dates.',
          board: board._id,
          list: createdLists[0]._id,
          position: 1000,
          coverColor: 'orange',
          labels: [{ color: 'blue', name: 'Guide' }],
        },
        {
          title: 'Try Board Automation (⚡) or Planner dock below',
          description: 'Configure automatic rules for new cards or inspect your upcoming due dates.',
          board: board._id,
          list: createdLists[0]._id,
          position: 2000,
          coverColor: 'purple',
        },
      ]);
    }
  }

  await logActivity({
    board: board._id,
    actor: req.user._id,
    type: 'board.created',
    message: `${req.user.name} created this board`,
  });

  const populated = await loadPopulatedBoard(board._id);

  res.status(201).json({
    success: true,
    board: formatBoardForUser(populated, req.user._id),
  });
});

export const getBoardById = asyncHandler(async (req, res) => {
  const board = req.board;
  const uid = req.user._id.toString();
  const now = new Date();

  const hasExistingView = board.lastViewedBy.some((v) => v.user.toString() === uid);
  if (hasExistingView) {
    await Board.updateOne(
      { _id: board._id, 'lastViewedBy.user': req.user._id },
      { $set: { 'lastViewedBy.$.viewedAt': now } },
      { timestamps: false }
    );
  } else {
    await Board.updateOne(
      { _id: board._id },
      { $push: { lastViewedBy: { user: req.user._id, viewedAt: now } } },
      { timestamps: false }
    );
  }

  const [populated, lists, cards, archivedListCount] = await Promise.all([
    loadPopulatedBoard(board._id),
    List.find({ board: board._id, isArchived: false }).sort({ position: 1, _id: 1 }),
    Card.find({ board: board._id, isArchived: false })
      .populate('members', 'name email avatarUrl')
      .sort({ position: 1, _id: 1 }),
    List.countDocuments({ board: board._id, isArchived: true }),
  ]);

  res.status(200).json({
    success: true,
    board: formatBoardForUser(populated, req.user._id),
    lists,
    cards,
    archivedListCount,
  });
});

export const updateBoard = asyncHandler(async (req, res) => {
  const board = req.board;
  const { title, background, isArchived, visibility } = req.body;
  const changes = [];

  if (typeof title === 'string' && title !== board.title) {
    board.title = title;
    changes.push(`renamed board to "${title}"`);
  }

  if (typeof background === 'string' && background !== board.background) {
    board.background = background;
    changes.push('updated board background');
  }

  if (typeof visibility === 'string' && visibility !== board.visibility) {
    board.visibility = visibility;
    changes.push(`set visibility to ${visibility}`);
  }

  if (typeof isArchived === 'boolean' && isArchived !== board.isArchived) {
    board.isArchived = isArchived;
    changes.push(isArchived ? 'closed this board' : 'reopened this board');
  }

  await board.save();

  if (changes.length > 0) {
    await logActivity({
      board: board._id,
      actor: req.user._id,
      type:
        typeof isArchived === 'boolean'
          ? isArchived
            ? 'board.archived'
            : 'board.restored'
          : 'board.updated',
      message: `${req.user.name} ${changes.join(' and ')}`,
    });
  }

  const populated = await loadPopulatedBoard(board._id);

  res.status(200).json({
    success: true,
    board: formatBoardForUser(populated, req.user._id),
  });
});

export const updateBoardLabel = asyncHandler(async (req, res) => {
  const board = req.board;
  const { color, name } = req.body;

  const existing = board.labels.find((l) => l.color === color);
  if (existing) {
    existing.name = name;
  } else {
    board.labels.push({ color, name });
  }
  await board.save();

  // Keep existing card labels of the same color synchronized with board label names
  await Card.updateMany(
    { board: board._id, 'labels.color': color },
    { $set: { 'labels.$[elem].name': name } },
    { arrayFilters: [{ 'elem.color': color }] }
  );

  const populated = await loadPopulatedBoard(board._id);

  res.status(200).json({
    success: true,
    board: formatBoardForUser(populated, req.user._id),
  });
});

export const deleteBoard = asyncHandler(async (req, res) => {
  const board = req.board;
  const boardId = board._id;

  if (board.workspace) {
    const ws = await Workspace.findById(board.workspace);
    if (ws?.settings?.boardDeletionRestriction === 'admin_only') {
      const member = ws.members.find((m) => m.user.toString() === req.user._id.toString());
      if (!member || member.role !== 'admin') {
        throw new AppError('Only Workspace admins can delete boards in this Workspace', 403);
      }
    }
  }

  await Promise.all([
    List.deleteMany({ board: boardId }),
    Card.deleteMany({ board: boardId }),
    Comment.deleteMany({ board: boardId }),
    Activity.deleteMany({ board: boardId }),
    AutomationRule.deleteMany({ board: boardId }),
    AutomationLog.deleteMany({ board: boardId }),
    Notification.deleteMany({ board: boardId }),
    purgeDocumentsByFilter({ board: boardId }),
  ]);
  await Board.deleteOne({ _id: boardId });

  await recordSecurityAudit({
    user: req.user,
    workspaceId: board.workspace || null,
    boardId,
    action: 'board.deleted',
    resourceType: 'Board',
    resourceId: boardId.toString(),
    outcome: 'success',
    riskLevel: 'MEDIUM',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
    details: { title: board.title },
  });

  res.status(200).json({
    success: true,
    message: 'Board permanently deleted',
  });
});

export const toggleStarBoard = asyncHandler(async (req, res) => {
  const board = req.board;
  const uid = req.user._id.toString();

  const alreadyStarred = board.starredBy.some((id) => id.toString() === uid);
  if (alreadyStarred) {
    board.starredBy = board.starredBy.filter((id) => id.toString() !== uid);
  } else {
    board.starredBy.push(req.user._id);
  }

  await board.save();

  res.status(200).json({
    success: true,
    isStarred: !alreadyStarred,
    starredBy: board.starredBy,
  });
});

export const inviteMember = asyncHandler(async (req, res) => {
  const board = req.board;
  const { email, role = 'member' } = req.body;

  if (role === 'owner' && req.boardRole !== 'owner') {
    throw new AppError('Only board owners can invite users with the owner role', 403);
  }

  const targetUser = await User.findOne({ email: email.toLowerCase() });
  if (!targetUser) {
    throw new AppError('No registered TaskBoard user found with that email', 404);
  }

  const alreadyMember = board.members.some(
    (m) => m.user.toString() === targetUser._id.toString()
  );
  if (alreadyMember) {
    throw new AppError('This user is already a member of the board', 409);
  }

  if (board.workspace) {
    const ws = await Workspace.findById(board.workspace);
    if (ws?.settings?.guestSharingRestriction === 'admin_only') {
      const targetInWs = ws.members.some(
        (m) => m.user.toString() === targetUser._id.toString()
      );
      if (!targetInWs) {
        const actorWsMember = ws.members.find(
          (m) => m.user.toString() === req.user._id.toString()
        );
        if (!actorWsMember || actorWsMember.role !== 'admin') {
          throw new AppError(
            'Only Workspace admins can share this board with external guests',
            403
          );
        }
      }
    }
  }

  board.members.push({
    user: targetUser._id,
    role,
    joinedAt: new Date(),
  });
  await board.save();

  await logActivity({
    board: board._id,
    actor: req.user._id,
    type: 'member.invited',
    message: `${req.user.name} added ${targetUser.name} (${role}) to this board`,
    meta: { targetUserId: targetUser._id, role },
  });

  if (targetUser._id.toString() !== req.user._id.toString()) {
    await createNotification({
      recipient: targetUser._id,
      actor: req.user._id,
      board: board._id,
      card: null,
      type: 'board_invite',
      message: `${req.user.name} shared board "${board.title}" with you`,
    });
  }

  const populated = await loadPopulatedBoard(board._id);

  res.status(201).json({
    success: true,
    board: formatBoardForUser(populated, req.user._id),
  });
});

export const updateMemberRole = asyncHandler(async (req, res) => {
  const board = req.board;
  const { userId } = req.params;
  const { role } = req.body;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new AppError('Invalid user identifier', 400);
  }

  const memberEntry = board.members.find((m) => m.user.toString() === userId);
  if (!memberEntry) {
    throw new AppError('User is not a member of this board', 404);
  }

  if (memberEntry.role === 'owner' && role !== 'owner') {
    const ownerCount = board.members.filter((m) => m.role === 'owner').length;
    if (ownerCount <= 1) {
      throw new AppError('A board must have at least one owner', 400);
    }
  }

  memberEntry.role = role;

  // Keep primary board.owner pointing to an active owner
  if (board.owner.toString() === userId && role !== 'owner') {
    const nextOwner = board.members.find((m) => m.role === 'owner');
    if (nextOwner) {
      board.owner = nextOwner.user;
    }
  }

  await board.save();

  await logActivity({
    board: board._id,
    actor: req.user._id,
    type: 'member.role_updated',
    message: `${req.user.name} changed a member role to ${role}`,
    meta: { targetUserId: userId, role },
  });

  await recordSecurityAudit({
    user: req.user,
    workspaceId: board.workspace || null,
    boardId: board._id,
    action: 'board.member.role_updated',
    resourceType: 'Board',
    resourceId: board._id.toString(),
    outcome: 'success',
    riskLevel: 'MEDIUM',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
    details: { targetUserId: userId, role },
  });

  const populated = await loadPopulatedBoard(board._id);

  res.status(200).json({
    success: true,
    board: formatBoardForUser(populated, req.user._id),
  });
});

export const removeMember = asyncHandler(async (req, res) => {
  const board = req.board;
  const { userId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new AppError('Invalid user identifier', 400);
  }

  const memberEntry = board.members.find((m) => m.user.toString() === userId);
  if (!memberEntry) {
    throw new AppError('User is not a member of this board', 404);
  }

  if (memberEntry.role === 'owner') {
    const ownerCount = board.members.filter((m) => m.role === 'owner').length;
    if (ownerCount <= 1) {
      throw new AppError('Cannot remove the last owner from the board', 400);
    }
  }

  board.members = board.members.filter((m) => m.user.toString() !== userId);
  board.starredBy = board.starredBy.filter((id) => id.toString() !== userId);
  board.lastViewedBy = board.lastViewedBy.filter((v) => v.user.toString() !== userId);

  if (board.owner.toString() === userId) {
    const nextOwner = board.members.find((m) => m.role === 'owner');
    if (nextOwner) {
      board.owner = nextOwner.user;
    }
  }

  await board.save();

  await logActivity({
    board: board._id,
    actor: req.user._id,
    type: 'member.removed',
    message: `${req.user.name} removed a member from this board`,
    meta: { targetUserId: userId },
  });

  const populated = await loadPopulatedBoard(board._id);

  res.status(200).json({
    success: true,
    board: formatBoardForUser(populated, req.user._id),
  });
});

export const getBoardActivities = asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 50, 100);

  const activities = await Activity.find({ board: req.board._id })
    .populate('actor', 'name email avatarUrl')
    .sort({ createdAt: -1 })
    .limit(limit);

  res.status(200).json({
    success: true,
    activities,
  });
});
