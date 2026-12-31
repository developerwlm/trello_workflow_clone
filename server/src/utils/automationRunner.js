import AutomationLog from '../models/AutomationLog.js';
import AutomationRule from '../models/AutomationRule.js';
import Card from '../models/Card.js';
import Comment from '../models/Comment.js';
import List from '../models/List.js';
import logActivity from './activityLogger.js';
import { createNotification } from './notificationService.js';
import { computeTargetPosition, getNextPosition, rebalancePositions } from './position.js';

const BOARD_LEVEL_ACTIONS = new Set([
  'sort_list',
  'archive_list_cards',
  'move_list_cards',
  'create_card_in_list',
]);

async function applyCardActions({
  board,
  freshCard,
  rule,
  actions,
  actorId,
  boardMemberIds,
  boardLabelNameMap,
}) {
  const appliedSummaries = [];
  let cardModified = false;

  for (const action of actions || []) {
    const payload = action.payload || {};

    if (action.type === 'add_label') {
      const color = payload.color;
      if (!['green', 'yellow', 'orange', 'red', 'purple', 'blue'].includes(color)) {
        continue;
      }
      const labelName =
        typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim()
          : boardLabelNameMap.get(color) || '';
      const alreadyHas = freshCard.labels.some(
        (l) => l.color === color && (!labelName || l.name === labelName)
      );
      if (!alreadyHas) {
        freshCard.labels.push({ color, name: labelName });
        cardModified = true;
        appliedSummaries.push(`added ${labelName || color} label`);
      }
    } else if (action.type === 'assign_member') {
      const rawUserId = payload.userId ? String(payload.userId) : '';
      const targetUserId = rawUserId === '__actor__' ? String(actorId) : rawUserId;
      if (targetUserId && boardMemberIds.has(targetUserId)) {
        const alreadyAssigned = freshCard.members.some(
          (m) => m.toString() === targetUserId
        );
        if (!alreadyAssigned) {
          freshCard.members.push(targetUserId);
          cardModified = true;
          appliedSummaries.push('assigned member');
        }
      }
    } else if (action.type === 'remove_all_members') {
      if ((freshCard.members || []).length > 0) {
        freshCard.members = [];
        cardModified = true;
        appliedSummaries.push('removed all members');
      }
    } else if (action.type === 'set_due_date_days') {
      const days = Number(payload.days);
      if (Number.isFinite(days) && days >= 0 && days <= 3650 && !freshCard.dueDate) {
        freshCard.dueDate = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
        if (typeof payload.reminder === 'string' && payload.reminder.trim()) {
          freshCard.dueReminder = payload.reminder.trim();
        }
        cardModified = true;
        appliedSummaries.push(`set due date (+${days}d)`);
      }
    } else if (action.type === 'mark_due_complete') {
      if (!freshCard.isCompleted) {
        freshCard.isCompleted = true;
        cardModified = true;
        appliedSummaries.push('marked due date complete');
      }
    } else if (action.type === 'remove_due_date') {
      if (freshCard.dueDate) {
        freshCard.dueDate = null;
        freshCard.dueReminder = 'none';
        cardModified = true;
        appliedSummaries.push('removed due date');
      }
    } else if (action.type === 'add_checklist') {
      const checklistTitle =
        typeof payload.title === 'string' && payload.title.trim()
          ? payload.title.trim()
          : 'Checklist';
      if (!freshCard.checklist) {
        const rawItems = Array.isArray(payload.items) ? payload.items : [];
        const items = rawItems
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter(Boolean)
          .slice(0, 30)
          .map((text) => ({ text, completed: false }));
        freshCard.checklist = { title: checklistTitle, items };
        cardModified = true;
        appliedSummaries.push(`added checklist "${checklistTitle}"`);
      }
    } else if (action.type === 'post_comment') {
      const text = typeof payload.text === 'string' ? payload.text.trim() : '';
      if (text) {
        const existingComment = await Comment.findOne({
          card: freshCard._id,
          text,
        });
        if (!existingComment) {
          await Comment.create({
            card: freshCard._id,
            board: board._id,
            author: actorId,
            text,
          });
          appliedSummaries.push('posted comment');
        }
      }
    } else if (action.type === 'move_card') {
      const targetListName =
        typeof payload.targetListName === 'string'
          ? payload.targetListName.trim().toLowerCase()
          : '';
      if (targetListName) {
        const boardLists = await List.find({
          board: board._id,
          isArchived: false,
        });
        const targetList = boardLists.find(
          (l) => l.title.trim().toLowerCase() === targetListName
        );
        if (targetList && targetList._id.toString() !== freshCard.list.toString()) {
          const targetCards = await Card.find({
            list: targetList._id,
            isArchived: false,
          })
            .select('position')
            .sort({ position: 1, _id: 1 });
          freshCard.list = targetList._id;
          if (payload.position === 'top' && targetCards.length > 0) {
            const { position } = computeTargetPosition(targetCards, 0);
            freshCard.position = position;
          } else {
            freshCard.position = getNextPosition(targetCards);
          }
          cardModified = true;
          appliedSummaries.push(`moved card to "${targetList.title}"`);
        }
      }
    } else if (action.type === 'notify_members') {
      const recipientIds = new Set();
      if (Array.isArray(payload.userIds) && payload.userIds.length > 0) {
        for (const uid of payload.userIds) {
          if (boardMemberIds.has(String(uid))) recipientIds.add(String(uid));
        }
      } else {
        for (const m of freshCard.members || []) {
          recipientIds.add(m.toString());
        }
      }

      const customMsg =
        typeof payload.message === 'string' && payload.message.trim()
          ? `${payload.message.trim()} ("${freshCard.title}")`
          : `Automation "${rule.name}" ran on "${freshCard.title}"`;

      for (const recipientId of recipientIds) {
        await createNotification({
          recipient: recipientId,
          actor: actorId,
          board: board._id,
          card: freshCard._id,
          type: 'automation',
          message: customMsg,
        });
      }
      if (recipientIds.size > 0) {
        appliedSummaries.push(`notified ${recipientIds.size} member(s)`);
      }
    }
  }

  if (cardModified) {
    await freshCard.save();
  }

  return appliedSummaries;
}

async function applyBoardLevelActions({ board, actions, actorId, boardMemberIds }) {
  const summaries = [];
  const createdCards = [];
  const boardLists = await List.find({ board: board._id, isArchived: false }).sort({
    position: 1,
    _id: 1,
  });

  const findListByName = (name) => {
    const target = String(name || '').trim().toLowerCase();
    if (!target) return null;
    return boardLists.find((l) => l.title.trim().toLowerCase() === target) || null;
  };

  for (const action of actions || []) {
    const payload = action.payload || {};

    if (action.type === 'sort_list') {
      const targetList = findListByName(payload.listName) || boardLists[0];
      if (!targetList) continue;
      const listCards = await Card.find({ list: targetList._id, isArchived: false }).sort({
        position: 1,
        _id: 1,
      });
      if (listCards.length > 0) {
        const mode = payload.sortBy || 'due_asc';
        listCards.sort((a, b) => {
          if (mode === 'title_asc') {
            return (a.title || '').localeCompare(b.title || '');
          }
          if (mode === 'created_desc') {
            return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
          }
          const da = a.dueDate ? new Date(a.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
          const db = b.dueDate ? new Date(b.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
          return da - db;
        });
        await rebalancePositions(
          Card,
          { list: targetList._id, isArchived: false },
          listCards.map((c) => c._id)
        );
        summaries.push(`sorted "${targetList.title}" by ${mode}`);
      }
    } else if (action.type === 'archive_list_cards') {
      const targetList = findListByName(payload.listName);
      if (!targetList) continue;
      const result = await Card.updateMany(
        { list: targetList._id, isArchived: false },
        { $set: { isArchived: true } }
      );
      summaries.push(`archived ${result.modifiedCount || 0} card(s) in "${targetList.title}"`);
    } else if (action.type === 'move_list_cards') {
      const sourceList = findListByName(payload.sourceListName);
      const destList = findListByName(payload.targetListName);
      if (!sourceList || !destList || sourceList._id.equals(destList._id)) continue;

      let sourceCards = await Card.find({ list: sourceList._id, isArchived: false }).sort({
        position: 1,
        _id: 1,
      });
      const limit = Number(payload.limit);
      if (Number.isFinite(limit) && limit > 0 && sourceCards.length > limit) {
        sourceCards = sourceCards.slice(0, Math.floor(limit));
      }
      const destCards = await Card.find({ list: destList._id, isArchived: false }).select(
        'position'
      );
      let nextPos = getNextPosition(destCards);
      for (const c of sourceCards) {
        c.list = destList._id;
        c.position = nextPos;
        nextPos += 1000;
        await c.save();
      }
      summaries.push(
        `moved ${sourceCards.length} card(s) from "${sourceList.title}" to "${destList.title}"`
      );
    } else if (action.type === 'create_card_in_list') {
      const destList = findListByName(payload.listName) || boardLists[0];
      if (!destList) continue;
      const cardTitle =
        typeof payload.title === 'string' && payload.title.trim()
          ? payload.title.trim()
          : 'Scheduled Task';
      const destCards = await Card.find({ list: destList._id, isArchived: false }).select(
        'position'
      );
      const assignList =
        payload.assignCreator && boardMemberIds.has(String(actorId)) ? [actorId] : [];
      const created = await Card.create({
        title: cardTitle,
        board: board._id,
        list: destList._id,
        position: getNextPosition(destCards),
        members: assignList,
      });
      createdCards.push(created);
      summaries.push(`created card "${cardTitle}" in "${destList.title}"`);
    }
  }

  return { summaries, createdCards };
}

function doesDueDateMatchRule(card, rule, nowMs = Date.now()) {
  if (!card?.dueDate || card.isCompleted || card.isArchived) return false;
  const dueMs = new Date(card.dueDate).getTime();
  const event = rule.trigger?.event;
  const sched = rule.trigger?.schedule || {};
  const amount = Math.max(0, Number(sched.offsetValue ?? 2) || 0);
  const unit = sched.offsetUnit || 'hours';
  const unitMs =
    unit === 'days'
      ? 24 * 60 * 60 * 1000
      : unit === 'minutes'
        ? 60 * 1000
        : 60 * 60 * 1000;
  const offsetMs = amount * unitMs;

  if (event === 'due_date_before') {
    return dueMs > nowMs && dueMs - nowMs <= offsetMs;
  }
  if (event === 'due_date_after') {
    return nowMs - dueMs >= offsetMs;
  }
  // due_date_moment
  return dueMs <= nowMs && nowMs - dueMs <= 24 * 60 * 60 * 1000;
}

/**
 * Executes enabled board automation rules matching the trigger event & list name.
 * Guards against duplicate actions, invalid board members/labels, and self-trigger loops.
 */
export async function runAutomationsForCard({
  board,
  card,
  list,
  event,
  actorId,
  depth = 0,
  visitedRuleIds = new Set(),
}) {
  if (!board || !card || depth > 0) {
    return [];
  }

  const enabledRules = await AutomationRule.find({
    board: board._id,
    enabled: true,
    'trigger.event': event,
  }).sort({ createdAt: 1 });

  if (enabledRules.length === 0) {
    return [];
  }

  const normalizedListTitle = list?.title?.trim().toLowerCase() || '';
  const requiresListMatch =
    event === 'card_created_in_list' || event === 'card_moved_to_list';

  const matchingRules = enabledRules.filter((rule) => {
    if (visitedRuleIds.has(rule._id.toString())) return false;
    if (requiresListMatch) {
      return rule.trigger?.listName?.trim().toLowerCase() === normalizedListTitle;
    }
    return true;
  });

  if (matchingRules.length === 0) {
    return [];
  }

  const boardMemberIds = new Set(
    (board.members || []).map((m) =>
      m.user?._id ? m.user._id.toString() : m.user?.toString()
    )
  );
  const boardLabelNameMap = new Map(
    (board.labels || []).map((l) => [l.color, l.name || ''])
  );

  const logs = [];

  for (const rule of matchingRules) {
    visitedRuleIds.add(rule._id.toString());

    try {
      const freshCard = await Card.findById(card._id);
      if (!freshCard || freshCard.isArchived) {
        const skippedLog = await AutomationLog.create({
          board: board._id,
          rule: rule._id,
          ruleName: rule.name,
          card: card._id,
          cardTitle: card.title,
          status: 'skipped',
          details: 'Card is missing or archived',
          executedAt: new Date(),
        });
        logs.push(skippedLog);
        continue;
      }

      const appliedSummaries = await applyCardActions({
        board,
        freshCard,
        rule,
        actions: rule.actions,
        actorId,
        boardMemberIds,
        boardLabelNameMap,
      });

      const logStatus = appliedSummaries.length > 0 ? 'success' : 'skipped';
      const detailsText =
        appliedSummaries.length > 0
          ? appliedSummaries.join(', ')
          : 'No new changes needed (already applied or targets unavailable)';

      const log = await AutomationLog.create({
        board: board._id,
        rule: rule._id,
        ruleName: rule.name,
        card: freshCard._id,
        cardTitle: freshCard.title,
        status: logStatus,
        details: detailsText,
        executedAt: new Date(),
      });
      logs.push(log);

      if (logStatus === 'success') {
        await AutomationRule.updateOne(
          { _id: rule._id },
          { $inc: { runCount: 1 }, $set: { lastRunAt: new Date() } }
        );
        await logActivity({
          board: board._id,
          card: freshCard._id,
          actor: actorId,
          type: 'automation.executed',
          message: `Automation "${rule.name}" ran: ${detailsText}`,
          meta: { ruleId: rule._id },
        });
      }
    } catch (err) {
      const failLog = await AutomationLog.create({
        board: board._id,
        rule: rule._id,
        ruleName: rule.name,
        card: card._id,
        cardTitle: card.title,
        status: 'failed',
        details: err?.message || 'Automation execution failed',
        executedAt: new Date(),
      });
      logs.push(failLog);
    }
  }

  return logs;
}

/**
 * Manually tests or executes any rule, custom button, scheduled workflow, or due-date automation.
 */
export async function executeAutomationRuleNow({ rule, board, actorId, targetCardId = null }) {
  const boardMemberIds = new Set(
    (board.members || []).map((m) =>
      m.user?._id ? m.user._id.toString() : m.user?.toString()
    )
  );
  const boardLabelNameMap = new Map(
    (board.labels || []).map((l) => [l.color, l.name || ''])
  );

  const actions = rule.actions || [];
  const hasBoardLevelActions = actions.some((a) => BOARD_LEVEL_ACTIONS.has(a.type));
  const logs = [];
  const updatedCards = [];
  const createdCards = [];

  if (hasBoardLevelActions && !targetCardId) {
    try {
      const { summaries, createdCards: created } = await applyBoardLevelActions({
        board,
        actions,
        actorId,
        boardMemberIds,
      });
      createdCards.push(...created);

      const status = summaries.length > 0 ? 'success' : 'skipped';
      const details =
        summaries.length > 0
          ? summaries.join(', ')
          : 'No matching list cards to process';

      const log = await AutomationLog.create({
        board: board._id,
        rule: rule._id,
        ruleName: rule.name,
        card: created[0]?._id || null,
        cardTitle: created[0]?.title || 'Board action',
        status,
        details,
        executedAt: new Date(),
      });
      logs.push(log);

      if (status === 'success') {
        rule.runCount = (rule.runCount || 0) + 1;
        rule.lastRunAt = new Date();
        await rule.save();

        await logActivity({
          board: board._id,
          actor: actorId,
          type: 'automation.executed',
          message: `Automation "${rule.name}" ran: ${details}`,
          meta: { ruleId: rule._id },
        });
      }
    } catch (err) {
      const failLog = await AutomationLog.create({
        board: board._id,
        rule: rule._id,
        ruleName: rule.name,
        card: null,
        cardTitle: 'Board action',
        status: 'failed',
        details: err?.message || 'Automation execution failed',
        executedAt: new Date(),
      });
      logs.push(failLog);
    }

    return { logs, updatedCards, createdCards };
  }

  let candidateCards = [];

  if (targetCardId) {
    const targetCard = await Card.findOne({
      _id: targetCardId,
      board: board._id,
      isArchived: false,
    });
    if (targetCard) candidateCards = [targetCard];
  } else if (rule.category === 'due_date' || String(rule.trigger?.event || '').startsWith('due_date_')) {
    const dueCards = await Card.find({
      board: board._id,
      isArchived: false,
      isCompleted: false,
      dueDate: { $ne: null },
    }).sort({ dueDate: 1 });
    const nowMs = Date.now();
    candidateCards = dueCards.filter((c) => doesDueDateMatchRule(c, rule, nowMs));
  } else if (rule.trigger?.listName) {
    const lists = await List.find({ board: board._id, isArchived: false });
    const matchedList = lists.find(
      (l) => l.title.trim().toLowerCase() === rule.trigger.listName.trim().toLowerCase()
    );
    if (matchedList) {
      const firstCard = await Card.findOne({
        list: matchedList._id,
        isArchived: false,
      }).sort({ position: -1, _id: -1 });
      if (firstCard) candidateCards = [firstCard];
    }
  } else {
    const firstCard = await Card.findOne({
      board: board._id,
      isArchived: false,
    }).sort({ updatedAt: -1 });
    if (firstCard) candidateCards = [firstCard];
  }

  if (candidateCards.length === 0) {
    const skippedLog = await AutomationLog.create({
      board: board._id,
      rule: rule._id,
      ruleName: rule.name,
      card: null,
      cardTitle: 'No matching cards',
      status: 'skipped',
      details:
        rule.category === 'due_date'
          ? 'No cards currently match this due-date trigger window'
          : 'No matching card found on board to run against',
      executedAt: new Date(),
    });
    logs.push(skippedLog);
    return { logs, updatedCards, createdCards };
  }

  for (const candidate of candidateCards) {
    try {
      const summaries = await applyCardActions({
        board,
        freshCard: candidate,
        rule,
        actions,
        actorId,
        boardMemberIds,
        boardLabelNameMap,
      });

      const status = summaries.length > 0 ? 'success' : 'skipped';
      const details =
        summaries.length > 0
          ? summaries.join(', ')
          : 'No new changes needed (already applied or targets unavailable)';

      const log = await AutomationLog.create({
        board: board._id,
        rule: rule._id,
        ruleName: rule.name,
        card: candidate._id,
        cardTitle: candidate.title,
        status,
        details,
        executedAt: new Date(),
      });
      logs.push(log);

      if (status === 'success') {
        updatedCards.push(candidate);
        await logActivity({
          board: board._id,
          card: candidate._id,
          actor: actorId,
          type: 'automation.executed',
          message: `Automation "${rule.name}" ran: ${details}`,
          meta: { ruleId: rule._id },
        });
      }
    } catch (err) {
      const failLog = await AutomationLog.create({
        board: board._id,
        rule: rule._id,
        ruleName: rule.name,
        card: candidate._id,
        cardTitle: candidate.title,
        status: 'failed',
        details: err?.message || 'Automation execution failed',
        executedAt: new Date(),
      });
      logs.push(failLog);
    }
  }

  if (updatedCards.length > 0) {
    rule.runCount = (rule.runCount || 0) + 1;
    rule.lastRunAt = new Date();
    await rule.save();
  }

  return { logs, updatedCards, createdCards };
}

export async function generateAutomationReport({ board, userId, type = 'snapshot' }) {
  const [lists, cards] = await Promise.all([
    List.find({ board: board._id, isArchived: false }).sort({ position: 1, _id: 1 }),
    Card.find({ board: board._id, isArchived: false })
      .populate('members', 'name email')
      .sort({ dueDate: 1, position: 1 }),
  ]);

  const listMap = new Map(lists.map((l) => [l._id.toString(), l.title]));
  const now = Date.now();
  const weekAhead = now + 7 * 24 * 60 * 60 * 1000;

  let title = 'Board snapshot';
  let subtitle = 'Summary of active lists and card progress.';
  let items = [];

  if (type === 'due_soon') {
    title = 'Due soon';
    subtitle = 'All open cards due within the next 7 days.';
    items = cards
      .filter((c) => {
        if (!c.dueDate || c.isCompleted) return false;
        const d = new Date(c.dueDate).getTime();
        return d >= now && d <= weekAhead;
      })
      .map((c) => ({
        cardId: c._id,
        title: c.title,
        listTitle: listMap.get(c.list.toString()) || 'List',
        dueDate: c.dueDate,
        isCompleted: c.isCompleted,
      }));
  } else if (type === 'overdue') {
    title = 'Overdue cards';
    subtitle = 'Open cards past their scheduled due date.';
    items = cards
      .filter((c) => c.dueDate && !c.isCompleted && new Date(c.dueDate).getTime() < now)
      .map((c) => ({
        cardId: c._id,
        title: c.title,
        listTitle: listMap.get(c.list.toString()) || 'List',
        dueDate: c.dueDate,
        isCompleted: c.isCompleted,
      }));
  } else if (type === 'my_cards') {
    title = 'My cards';
    subtitle = 'All active cards assigned to you.';
    const uid = String(userId);
    items = cards
      .filter((c) => (c.members || []).some((m) => String(m._id || m) === uid))
      .map((c) => ({
        cardId: c._id,
        title: c.title,
        listTitle: listMap.get(c.list.toString()) || 'List',
        dueDate: c.dueDate,
        isCompleted: c.isCompleted,
      }));
  } else {
    items = lists.map((l) => {
      const listCards = cards.filter((c) => c.list.toString() === l._id.toString());
      const completedCount = listCards.filter((c) => c.isCompleted).length;
      return {
        listId: l._id,
        title: l.title,
        totalCards: listCards.length,
        completedCards: completedCount,
      };
    });
  }

  const completedTotal = cards.filter((c) => c.isCompleted).length;

  return {
    type,
    title,
    subtitle,
    boardTitle: board.title,
    generatedAt: new Date().toISOString(),
    summary: {
      totalLists: lists.length,
      totalCards: cards.length,
      completedCards: completedTotal,
      matchingCount: items.length,
    },
    items,
  };
}
