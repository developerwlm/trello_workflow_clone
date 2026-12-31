import Board from '../models/Board.js';
import Workspace from '../models/Workspace.js';

export function normalizeShortNameBase(input = 'workspace') {
  const cleaned = String(input)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '')
    .slice(0, 40);
  return cleaned.length >= 2 ? cleaned : 'workspace';
}

export async function generateUniqueWorkspaceShortName(seedText, excludeId = null) {
  const base = normalizeShortNameBase(seedText);
  let candidate = base;
  let counter = 1;

  while (
    await Workspace.exists({
      shortName: candidate,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    })
  ) {
    counter += 1;
    const suffix = `_${counter}`;
    candidate = `${base.slice(0, 60 - suffix.length)}${suffix}`;
  }

  return candidate;
}

export async function ensurePersonalWorkspace(user) {
  const existing = await Workspace.findOne({ 'members.user': user._id }).sort({ createdAt: 1 });
  if (existing) {
    return existing;
  }

  const base = user.username ? `${user.username}_workspace` : `${user.name || 'user'}_workspace`;
  const shortName = await generateUniqueWorkspaceShortName(base);

  const ws = await Workspace.create({
    name: 'TaskBoard Workspace',
    shortName,
    visibility: 'private',
    owner: user._id,
    members: [{ user: user._id, role: 'admin', joinedAt: new Date() }],
  });

  // Link any owned boards that were created before workspaces existed
  await Board.updateMany(
    {
      owner: user._id,
      $or: [{ workspace: null }, { workspace: { $exists: false } }],
    },
    { $set: { workspace: ws._id } }
  );

  return ws;
}

export function formatWorkspaceForUser(workspaceDoc, userId) {
  const ws = workspaceDoc.toObject ? workspaceDoc.toObject() : { ...workspaceDoc };
  const uid = userId.toString();
  const entry = (ws.members || []).find((m) => {
    const mid = m.user?._id ? m.user._id.toString() : m.user?.toString();
    return mid === uid;
  });

  return {
    ...ws,
    myRole: entry?.role || 'normal',
  };
}
