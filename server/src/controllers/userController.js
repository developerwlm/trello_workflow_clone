import mongoose from 'mongoose';
import Activity from '../models/Activity.js';
import AutomationRule from '../models/AutomationRule.js';
import Board from '../models/Board.js';
import Card from '../models/Card.js';
import Comment from '../models/Comment.js';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { hashToken, REFRESH_COOKIE_NAME } from '../utils/tokens.js';
import { ensurePersonalWorkspace } from '../utils/workspaceHelper.js';
import { authorizeAndAuditExport } from '../security/protection/exportProtection.js';

export const updateMyProfile = asyncHandler(async (req, res) => {
  const user = req.user;
  const { name, username, bio } = req.body;

  if (typeof name === 'string') {
    user.name = name;
  }

  if (typeof username === 'string') {
    const normalized = username.toLowerCase();
    if (normalized !== user.username) {
      const taken = await User.exists({
        username: normalized,
        _id: { $ne: user._id },
      });
      if (taken) {
        throw new AppError('This username is already taken', 409);
      }
      user.username = normalized;
    }
  }

  if (typeof bio === 'string') {
    user.bio = bio;
  }

  await user.save();

  res.status(200).json({
    success: true,
    user: user.toSafeObject(),
  });
});

export const updateMyPreferences = asyncHandler(async (req, res) => {
  const user = req.user;
  const incoming = req.body;

  if (!user.preferences) {
    user.preferences = {};
  }

  if (typeof incoming.emailFrequency === 'string') {
    user.preferences.emailFrequency = incoming.emailFrequency;
  }

  if (incoming.emailTypes && typeof incoming.emailTypes === 'object') {
    if (!user.preferences.emailTypes) {
      user.preferences.emailTypes = {};
    }
    for (const key of [
      'comments',
      'dueDates',
      'removedFromCard',
      'attachments',
      'cardsCreated',
      'cardsMoved',
      'cardsArchived',
    ]) {
      if (typeof incoming.emailTypes[key] === 'boolean') {
        user.preferences.emailTypes[key] = incoming.emailTypes[key];
      }
    }
  }

  for (const flag of [
    'suggestionsEnabled',
    'colorblindMode',
    'keyboardShortcutsEnabled',
    'labsEnabled',
    'customWidgetCards',
  ]) {
    if (typeof incoming[flag] === 'boolean') {
      user.preferences[flag] = incoming[flag];
    }
  }

  if (typeof incoming.theme === 'string') {
    user.preferences.theme = incoming.theme;
  }

  await user.save();

  res.status(200).json({
    success: true,
    user: user.toSafeObject(),
  });
});

export const getMyActivity = asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 15, 1), 50);
  const before = req.query.before ? new Date(req.query.before) : null;

  await ensurePersonalWorkspace(req.user);

  const [boards, workspaces] = await Promise.all([
    Board.find({
      'members.user': req.user._id,
      isArchived: false,
    }).select('_id title'),
    Workspace.find({ 'members.user': req.user._id })
      .select('_id name visibility shortName')
      .sort({ createdAt: 1 }),
  ]);

  const boardIds = boards.map((b) => b._id);

  const filter = {
    board: { $in: boardIds },
    actor: req.user._id,
  };

  if (before && !Number.isNaN(before.getTime())) {
    filter.createdAt = { $lt: before };
  }

  const rows = await Activity.find(filter)
    .populate('actor', 'name username avatarUrl')
    .populate('board', 'title')
    .populate('card', 'title')
    .sort({ createdAt: -1 })
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const activities = hasMore ? rows.slice(0, limit) : rows;

  res.status(200).json({
    success: true,
    activities,
    hasMore,
    boards,
    workspaces,
  });
});

export const getMyAssignedCards = asyncHandler(async (req, res) => {
  const boards = await Board.find({
    'members.user': req.user._id,
    isArchived: false,
  }).select('_id title background');

  const boardIds = boards.map((b) => b._id);

  const cards = await Card.find({
    board: { $in: boardIds },
    isArchived: false,
    members: req.user._id,
  })
    .populate('board', 'title background')
    .populate('list', 'title color')
    .populate('members', 'name email username avatarUrl')
    .sort({ dueDate: 1, updatedAt: -1 });

  res.status(200).json({
    success: true,
    cards,
    boards,
  });
});

export const getMySessions = asyncHandler(async (req, res) => {
  const userWithTokens = await User.findById(req.user._id).select('+refreshTokenHashes');
  const now = new Date();
  const activeSessions = (userWithTokens?.refreshTokenHashes || []).filter(
    (entry) => entry.expiresAt && entry.expiresAt > now
  );

  res.status(200).json({
    success: true,
    activeSessionCount: activeSessions.length,
    sessions: activeSessions.map((s) => ({
      ipMasked: s.ipMasked || '',
      userAgent: s.userAgent || '',
      lastActiveAt: s.lastActiveAt || s.createdAt || null,
      createdAt: s.createdAt || null,
      isCurrent: Boolean(req.sessionId && s.sessionId === req.sessionId),
    })),
  });
});

export const revokeOtherSessions = asyncHandler(async (req, res) => {
  const userWithTokens = await User.findById(req.user._id).select('+refreshTokenHashes');
  const rawCurrent = req.cookies?.[REFRESH_COOKIE_NAME];
  const currentHash = rawCurrent ? hashToken(rawCurrent) : null;
  const currentSid = req.sessionId || null;
  const now = new Date();

  const kept = (userWithTokens.refreshTokenHashes || []).filter((entry) => {
    if (!entry.expiresAt || entry.expiresAt <= now) return false;
    if (currentSid && entry.sessionId === currentSid) return true;
    if (currentHash && entry.tokenHash === currentHash) return true;
    return false;
  });

  userWithTokens.refreshTokenHashes = kept;
  await userWithTokens.save();

  res.status(200).json({
    success: true,
    activeSessionCount: kept.length,
    message: 'Signed out of all other sessions',
  });
});

export const exportPersonalData = asyncHandler(async (req, res) => {
  const [boards, assignedCards, comments] = await Promise.all([
    Board.find({ 'members.user': req.user._id })
      .select('title background isArchived createdAt updatedAt')
      .lean(),
    Card.find({ members: req.user._id })
      .select('title description dueDate isCompleted labels checklist createdAt updatedAt')
      .lean(),
    Comment.find({ author: req.user._id })
      .select('text createdAt updatedAt')
      .lean(),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    account: req.user.toSafeObject(),
    boards,
    assignedCards,
    comments,
  };

  await authorizeAndAuditExport({
    user: req.user,
    exportType: 'personal_json',
    resourceType: 'User',
    resourceId: req.user._id.toString(),
    recordCount: boards.length + assignedCards.length + comments.length,
    reqContext: req.security || {},
  });

  res.setHeader('Content-Type', 'application/json');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="taskboard-${req.user.username || 'personal'}-data.json"`
  );
  res.status(200).send(JSON.stringify(payload, null, 2));
});

export const getMyApplications = asyncHandler(async (req, res) => {
  const boards = await Board.find({
    'members.user': req.user._id,
    isArchived: false,
  }).select('_id title');

  const boardIds = boards.map((b) => b._id);

  const rules = await AutomationRule.find({
    board: { $in: boardIds },
  })
    .populate('board', 'title')
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    googleLinked: Boolean(req.user.googleId),
    rules,
  });
});

export const revokeApplicationRule = asyncHandler(async (req, res) => {
  const { ruleId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(ruleId)) {
    throw new AppError('Invalid rule identifier', 400);
  }

  const rule = await AutomationRule.findById(ruleId);
  if (!rule) {
    throw new AppError('Rule not found', 404);
  }

  const board = await Board.findById(rule.board);
  const isMember = board?.members.some(
    (m) => m.user.toString() === req.user._id.toString()
  );
  if (!isMember) {
    throw new AppError('Access denied', 403);
  }

  rule.enabled = false;
  await rule.save();

  res.status(200).json({
    success: true,
    rule,
  });
});
