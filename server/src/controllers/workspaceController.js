import mongoose from 'mongoose';
import Board from '../models/Board.js';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';
import {
  ensurePersonalWorkspace,
  formatWorkspaceForUser,
  generateUniqueWorkspaceShortName,
} from '../utils/workspaceHelper.js';
import { recordSecurityAudit } from '../security/audit/auditLogger.js';

async function loadWorkspaceAndVerifyAccess(workspaceId, userId, { requireAdmin = false } = {}) {
  if (!mongoose.Types.ObjectId.isValid(workspaceId)) {
    throw new AppError('Invalid workspace identifier', 400);
  }

  const ws = await Workspace.findById(workspaceId)
    .populate('owner', 'name email username avatarUrl')
    .populate('members.user', 'name email username avatarUrl');

  if (!ws) {
    throw new AppError('Workspace not found', 404);
  }

  const uid = userId.toString();
  const member = ws.members.find((m) => {
    const mid = m.user?._id ? m.user._id.toString() : m.user?.toString();
    return mid === uid;
  });

  if (!member) {
    throw new AppError('You do not have access to this Workspace', 403);
  }

  if (requireAdmin && member.role !== 'admin') {
    throw new AppError('Only Workspace admins can perform this action', 403);
  }

  return { ws, member };
}

export const listWorkspaces = asyncHandler(async (req, res) => {
  await ensurePersonalWorkspace(req.user);

  const workspaces = await Workspace.find({ 'members.user': req.user._id })
    .populate('owner', 'name email username avatarUrl')
    .populate('members.user', 'name email username avatarUrl')
    .sort({ createdAt: 1 });

  res.status(200).json({
    success: true,
    workspaces: workspaces.map((ws) => formatWorkspaceForUser(ws, req.user._id)),
  });
});

export const createWorkspace = asyncHandler(async (req, res) => {
  const { name, shortName, website = '', description = '', visibility = 'private' } = req.body;

  let resolvedShortName = '';
  if (typeof shortName === 'string' && shortName.trim()) {
    const cleaned = shortName.trim().toLowerCase();
    const conflict = await Workspace.exists({ shortName: cleaned });
    if (conflict) {
      throw new AppError('This Workspace short name is already taken', 409);
    }
    resolvedShortName = cleaned;
  } else {
    resolvedShortName = await generateUniqueWorkspaceShortName(name);
  }

  const created = await Workspace.create({
    name,
    shortName: resolvedShortName,
    website,
    description,
    visibility,
    owner: req.user._id,
    members: [{ user: req.user._id, role: 'admin', joinedAt: new Date() }],
  });

  const populated = await Workspace.findById(created._id)
    .populate('owner', 'name email username avatarUrl')
    .populate('members.user', 'name email username avatarUrl');

  res.status(201).json({
    success: true,
    workspace: formatWorkspaceForUser(populated, req.user._id),
  });
});

export const getWorkspaceById = asyncHandler(async (req, res) => {
  const { ws } = await loadWorkspaceAndVerifyAccess(req.params.id, req.user._id);

  res.status(200).json({
    success: true,
    workspace: formatWorkspaceForUser(ws, req.user._id),
  });
});

export const updateWorkspace = asyncHandler(async (req, res) => {
  const { ws } = await loadWorkspaceAndVerifyAccess(req.params.id, req.user._id, {
    requireAdmin: true,
  });

  const { name, shortName, website, description, visibility, settings } = req.body;

  if (typeof name === 'string') {
    ws.name = name;
  }

  if (typeof shortName === 'string') {
    const normalized = shortName.trim().toLowerCase();
    if (normalized !== ws.shortName) {
      const taken = await Workspace.exists({
        shortName: normalized,
        _id: { $ne: ws._id },
      });
      if (taken) {
        throw new AppError('This Workspace short name is already taken', 409);
      }
      ws.shortName = normalized;
    }
  }

  if (typeof website === 'string') {
    ws.website = website;
  }

  if (typeof description === 'string') {
    ws.description = description;
  }

  if (typeof visibility === 'string') {
    ws.visibility = visibility;
  }

  if (settings && typeof settings === 'object') {
    if (!ws.settings) ws.settings = {};
    if (typeof settings.aiEnabled === 'boolean') {
      ws.settings.aiEnabled = settings.aiEnabled;
    }
    if (typeof settings.membershipRestriction === 'string') {
      ws.settings.membershipRestriction = settings.membershipRestriction;
    }
    if (typeof settings.allowedDomain === 'string') {
      ws.settings.allowedDomain = settings.allowedDomain;
    }
    if (typeof settings.boardCreationRestriction === 'string') {
      ws.settings.boardCreationRestriction = settings.boardCreationRestriction;
    }
    if (typeof settings.boardDeletionRestriction === 'string') {
      ws.settings.boardDeletionRestriction = settings.boardDeletionRestriction;
    }
    if (typeof settings.guestSharingRestriction === 'string') {
      ws.settings.guestSharingRestriction = settings.guestSharingRestriction;
    }
  }

  await ws.save();

  const populated = await Workspace.findById(ws._id)
    .populate('owner', 'name email username avatarUrl')
    .populate('members.user', 'name email username avatarUrl');

  res.status(200).json({
    success: true,
    workspace: formatWorkspaceForUser(populated, req.user._id),
  });
});

export const inviteWorkspaceMember = asyncHandler(async (req, res) => {
  const { ws } = await loadWorkspaceAndVerifyAccess(req.params.id, req.user._id, {
    requireAdmin: true,
  });

  const { email, role = 'normal', boardId } = req.body;
  const normalizedEmail = email.toLowerCase();

  if (
    ws.settings?.membershipRestriction === 'domain' &&
    ws.settings?.allowedDomain
  ) {
    const emailDomain = normalizedEmail.split('@')[1] || '';
    if (emailDomain !== ws.settings.allowedDomain.toLowerCase()) {
      throw new AppError(
        `Membership restricted to @${ws.settings.allowedDomain} accounts`,
        403
      );
    }
  }

  const targetUser = await User.findOne({ email: normalizedEmail });
  if (!targetUser) {
    throw new AppError('No registered TaskBoard user found with that email', 404);
  }

  const alreadyMember = ws.members.some((m) => {
    const mid = m.user?._id ? m.user._id.toString() : m.user?.toString();
    return mid === targetUser._id.toString();
  });

  if (alreadyMember) {
    throw new AppError('This user is already a Workspace member', 409);
  }

  ws.members.push({
    user: targetUser._id,
    role,
    joinedAt: new Date(),
  });
  await ws.save();

  // Optionally also add to a chosen board if actor is board member
  if (boardId && mongoose.Types.ObjectId.isValid(boardId)) {
    const board = await Board.findById(boardId);
    if (board) {
      const actorOnBoard = board.members.some(
        (m) => m.user.toString() === req.user._id.toString()
      );
      const targetOnBoard = board.members.some(
        (m) => m.user.toString() === targetUser._id.toString()
      );
      if (actorOnBoard && !targetOnBoard) {
        board.members.push({
          user: targetUser._id,
          role: role === 'admin' ? 'owner' : 'member',
          joinedAt: new Date(),
        });
        await board.save();
      }
    }
  }

  const populated = await Workspace.findById(ws._id)
    .populate('owner', 'name email username avatarUrl')
    .populate('members.user', 'name email username avatarUrl');

  res.status(201).json({
    success: true,
    workspace: formatWorkspaceForUser(populated, req.user._id),
  });
});

export const updateWorkspaceMemberRole = asyncHandler(async (req, res) => {
  const { ws } = await loadWorkspaceAndVerifyAccess(req.params.id, req.user._id, {
    requireAdmin: true,
  });

  const { userId } = req.params;
  const { role } = req.body;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new AppError('Invalid user identifier', 400);
  }

  const entry = ws.members.find((m) => {
    const mid = m.user?._id ? m.user._id.toString() : m.user?.toString();
    return mid === userId;
  });

  if (!entry) {
    throw new AppError('User is not a member of this Workspace', 404);
  }

  if (entry.role === 'admin' && role !== 'admin') {
    const adminCount = ws.members.filter((m) => m.role === 'admin').length;
    if (adminCount <= 1) {
      throw new AppError('There must be at least one admin in a Workspace', 400);
    }
  }

  entry.role = role;
  await ws.save();

  await recordSecurityAudit({
    user: req.user,
    workspaceId: ws._id,
    action: 'workspace.member.role_updated',
    resourceType: 'Workspace',
    resourceId: ws._id.toString(),
    outcome: 'success',
    riskLevel: 'MEDIUM',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
    details: { targetUserId: userId, role },
  });

  const populated = await Workspace.findById(ws._id)
    .populate('owner', 'name email username avatarUrl')
    .populate('members.user', 'name email username avatarUrl');

  res.status(200).json({
    success: true,
    workspace: formatWorkspaceForUser(populated, req.user._id),
  });
});

export const removeWorkspaceMember = asyncHandler(async (req, res) => {
  const { ws, member } = await loadWorkspaceAndVerifyAccess(req.params.id, req.user._id);
  const { userId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new AppError('Invalid user identifier', 400);
  }

  const isSelf = userId === req.user._id.toString();
  if (!isSelf && member.role !== 'admin') {
    throw new AppError('Only Workspace admins can remove other members', 403);
  }

  const entry = ws.members.find((m) => {
    const mid = m.user?._id ? m.user._id.toString() : m.user?.toString();
    return mid === userId;
  });

  if (!entry) {
    throw new AppError('User is not a member of this Workspace', 404);
  }

  if (entry.role === 'admin') {
    const adminCount = ws.members.filter((m) => m.role === 'admin').length;
    if (adminCount <= 1) {
      throw new AppError('Cannot remove the last admin from the Workspace', 400);
    }
  }

  ws.members = ws.members.filter((m) => {
    const mid = m.user?._id ? m.user._id.toString() : m.user?.toString();
    return mid !== userId;
  });

  if (ws.owner.toString() === userId) {
    const nextAdmin = ws.members.find((m) => m.role === 'admin') || ws.members[0];
    if (nextAdmin) {
      ws.owner = nextAdmin.user._id || nextAdmin.user;
    }
  }

  await ws.save();

  const populated = await Workspace.findById(ws._id)
    .populate('owner', 'name email username avatarUrl')
    .populate('members.user', 'name email username avatarUrl');

  res.status(200).json({
    success: true,
    workspace: formatWorkspaceForUser(populated, req.user._id),
  });
});
