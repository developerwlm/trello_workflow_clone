import Board from '../models/Board.js';
import Card from '../models/Card.js';
import Notification from '../models/Notification.js';

export async function createNotification({
  recipient,
  actor,
  board,
  card,
  type,
  message,
}) {
  return Notification.create({
    recipient,
    actor,
    board,
    card,
    type,
    message,
    isRead: false,
  });
}

const inFlightDueSyncs = new Map();

/**
 * Ensures each due_soon or overdue notification is generated at most once per (recipient, card, type)
 * for active cards assigned to the user (or unassigned cards on boards owned by the user).
 */
export async function syncDueNotificationsForUser(userId) {
  const uid = userId.toString();
  if (inFlightDueSyncs.has(uid)) {
    return inFlightDueSyncs.get(uid);
  }

  const syncPromise = runSyncDueNotificationsForUser(userId, uid).finally(() => {
    inFlightDueSyncs.delete(uid);
  });
  inFlightDueSyncs.set(uid, syncPromise);
  return syncPromise;
}

async function runSyncDueNotificationsForUser(userId, uid) {
  const boards = await Board.find({
    'members.user': userId,
    isArchived: false,
  }).select('_id owner');

  if (boards.length === 0) return;

  const boardIds = boards.map((b) => b._id);
  const ownedBoardSet = new Set(
    boards.filter((b) => b.owner.toString() === uid).map((b) => b._id.toString())
  );

  const dueCards = await Card.find({
    board: { $in: boardIds },
    isArchived: false,
    isCompleted: false,
    dueDate: { $ne: null },
  }).select('title board members dueDate');

  if (dueCards.length === 0) return;

  const existingNotifs = await Notification.find({
    recipient: userId,
    type: { $in: ['due_soon', 'overdue'] },
    card: { $in: dueCards.map((c) => c._id) },
  }).select('card type');

  const existingKeys = new Set(
    existingNotifs.map((n) => `${n.card.toString()}:${n.type}`)
  );

  const nowMs = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const toInsert = [];

  for (const card of dueCards) {
    const isAssigned = (card.members || []).some((m) => m.toString() === uid);
    const isUnassignedOwned =
      (card.members || []).length === 0 && ownedBoardSet.has(card.board.toString());

    if (!isAssigned && !isUnassignedOwned) continue;

    const dueMs = new Date(card.dueDate).getTime();
    if (Number.isNaN(dueMs)) continue;

    let notifType = null;
    let message = '';

    if (dueMs < nowMs) {
      notifType = 'overdue';
      message = `Card "${card.title}" is overdue`;
    } else if (dueMs - nowMs <= dayMs) {
      notifType = 'due_soon';
      message = `Card "${card.title}" is due within 24 hours`;
    }

    if (!notifType) continue;

    const key = `${card._id.toString()}:${notifType}`;
    if (existingKeys.has(key)) continue;

    existingKeys.add(key);
    toInsert.push({
      recipient: userId,
      actor: userId,
      board: card.board,
      card: card._id,
      type: notifType,
      message,
      isRead: false,
    });
  }

  if (toInsert.length > 0) {
    await Notification.insertMany(toInsert);
  }
}
