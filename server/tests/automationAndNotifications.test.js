import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard_phase5_test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_characters_minimum_key';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_characters_minimum_key';
process.env.CLIENT_URL = 'http://localhost:5173';

const { default: createApp } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { default: AutomationLog } = await import('../src/models/AutomationLog.js');
const { default: AutomationRule } = await import('../src/models/AutomationRule.js');
const { default: Board } = await import('../src/models/Board.js');
const { default: Card } = await import('../src/models/Card.js');
const { default: Comment } = await import('../src/models/Comment.js');
const { default: List } = await import('../src/models/List.js');
const { default: Notification } = await import('../src/models/Notification.js');
const { default: User } = await import('../src/models/User.js');
const { runSeed } = await import('../src/utils/seed.js');

const app = createApp();

async function registerAgent(name, email) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    name,
    email,
    password: 'Password123!',
  });
  assert.equal(res.status, 201);
  return { agent, user: res.body.user };
}

describe('Phase 5: Automation Engine, Notifications & Seed Tests', () => {
  before(async () => {
    await connectDB(process.env.MONGO_URI);
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
    await Promise.all([
      User.syncIndexes(),
      Board.syncIndexes(),
      List.syncIndexes(),
      Card.syncIndexes(),
      Comment.syncIndexes(),
      AutomationRule.syncIndexes(),
      AutomationLog.syncIndexes(),
      Notification.syncIndexes(),
    ]);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDB();
  });

  it('executes To Do automation once on matching list, skips other lists, respects disable toggle, and leaves unrelated cards untouched', async () => {
    const { agent: ownerAgent } = await registerAgent('Owner', 'owner@example.com');
    const { agent: memberAgent, user: member } = await registerAgent(
      'Member',
      'member@example.com'
    );

    const boardRes = await ownerAgent.post('/api/boards').send({ title: 'CRM Board' });
    const boardId = boardRes.body.board._id;
    await ownerAgent.post(`/api/boards/${boardId}/members`).send({ email: member.email });

    const todoList = (
      await ownerAgent.post('/api/lists').send({ boardId, title: 'To Do' })
    ).body.list;
    const doingList = (
      await ownerAgent.post('/api/lists').send({ boardId, title: 'In Progress' })
    ).body.list;

    // Create unrelated card before automation rule exists
    const unrelatedCard = (
      await ownerAgent.post('/api/cards').send({
        listId: doingList._id,
        title: 'to create the full stack project for Dev suzuki',
      })
    ).body.card;

    // Create enabled New To Do Card rule (both create + move rules)
    const createRuleRes = await ownerAgent
      .post(`/api/boards/${boardId}/automations`)
      .send({
        name: 'New To Do Card Automation',
        enabled: true,
        trigger: { event: 'card_created_in_list', listName: 'To Do' },
        actions: [
          { type: 'add_label', payload: { color: 'blue', name: 'Backend' } },
          { type: 'assign_member', payload: { userId: member._id } },
          { type: 'set_due_date_days', payload: { days: 2 } },
          {
            type: 'add_checklist',
            payload: { title: 'QA Checklist', items: ['Check spec', 'Verify PR'] },
          },
          { type: 'post_comment', payload: { text: 'Auto-triaged in To Do' } },
          { type: 'notify_members', payload: { message: 'Triage required' } },
        ],
      });
    assert.equal(createRuleRes.status, 201);
    const ruleId = createRuleRes.body.rule._id;

    // 1. Create card in To Do -> automation executes cleanly once
    const todoCardRes = await ownerAgent.post('/api/cards').send({
      listId: todoList._id,
      title: 'TEST-001 – New To Do Automation',
    });
    assert.equal(todoCardRes.status, 201);
    const automatedCard = todoCardRes.body.card;
    assert.equal(automatedCard.labels.length, 1);
    assert.equal(automatedCard.labels[0].color, 'blue');
    assert.equal(automatedCard.members.length, 1);
    assert.equal(automatedCard.members[0]._id, member._id);
    assert.ok(automatedCard.dueDate);
    assert.equal(automatedCard.checklist.title, 'QA Checklist');
    assert.equal(automatedCard.checklist.items.length, 2);

    const cardDetails = await ownerAgent.get(`/api/cards/${automatedCard._id}`);
    assert.equal(cardDetails.body.comments.length, 1);
    assert.equal(cardDetails.body.comments[0].text, 'Auto-triaged in To Do');

    // Member received automation notification
    const notifRes = await memberAgent.get('/api/notifications?unreadOnly=true');
    assert.equal(notifRes.status, 200);
    assert.ok(notifRes.body.unreadCount >= 1);
    assert.ok(
      notifRes.body.notifications.some((n) => n.type === 'automation')
    );

    // 2. Create card in In Progress -> To Do automation does NOT run
    const nonTodoCardRes = await ownerAgent.post('/api/cards').send({
      listId: doingList._id,
      title: 'TEST-012 – Control Card',
    });
    assert.equal(nonTodoCardRes.body.card.labels.length, 0);
    assert.equal(nonTodoCardRes.body.card.members.length, 0);

    // 3. Disable rule -> creating in To Do does NOT run
    await ownerAgent.patch(`/api/automations/${ruleId}`).send({ enabled: false });
    const disabledCardRes = await ownerAgent.post('/api/cards').send({
      listId: todoList._id,
      title: 'TEST-016 – Disabled Rule',
    });
    assert.equal(disabledCardRes.body.card.labels.length, 0);

    // 4. Verify Automation Logs recorded exactly 1 execution
    const autoRes = await ownerAgent.get(`/api/boards/${boardId}/automations`);
    assert.equal(autoRes.status, 200);
    assert.equal(autoRes.body.logs.length, 1);
    assert.equal(autoRes.body.logs[0].status, 'success');

    // 5. Verify unrelated card remained untouched
    const checkUnrelated = await ownerAgent.get(`/api/cards/${unrelatedCard._id}`);
    assert.equal(checkUnrelated.body.card.labels.length, 0);
    assert.equal(checkUnrelated.body.card.members.length, 0);
    assert.equal(checkUnrelated.body.comments.length, 0);
  });

  it('triggers card_moved_to_list automation without self-trigger loops and generates assignment & due-date notifications', async () => {
    const { agent: ownerAgent } = await registerAgent('Owner', 'owner@example.com');
    const { agent: memberAgent, user: member } = await registerAgent(
      'Assignee',
      'assignee@example.com'
    );

    const boardRes = await ownerAgent.post('/api/boards').send({ title: 'Move & Notify' });
    const boardId = boardRes.body.board._id;
    await ownerAgent.post(`/api/boards/${boardId}/members`).send({ email: member.email });

    const backlog = (
      await ownerAgent.post('/api/lists').send({ boardId, title: 'Backlog' })
    ).body.list;
    const todo = (
      await ownerAgent.post('/api/lists').send({ boardId, title: 'To Do' })
    ).body.list;
    const inProgress = (
      await ownerAgent.post('/api/lists').send({ boardId, title: 'In Progress' })
    ).body.list;

    // Rule on move to To Do that also moves card to In Progress (must not infinite loop)
    await ownerAgent.post(`/api/boards/${boardId}/automations`).send({
      name: 'Auto-Start To Do',
      enabled: true,
      trigger: { event: 'card_moved_to_list', listName: 'To Do' },
      actions: [
        { type: 'add_label', payload: { color: 'green', name: 'Ready' } },
        { type: 'move_card', payload: { targetListName: 'In Progress' } },
      ],
    });

    const card = (
      await ownerAgent.post('/api/cards').send({
        listId: backlog._id,
        title: 'Move Trigger Card',
      })
    ).body.card;

    const moveRes = await ownerAgent
      .patch(`/api/cards/${card._id}/move`)
      .send({ targetListId: todo._id, targetIndex: 0 });
    assert.equal(moveRes.status, 200);
    assert.equal(moveRes.body.card.list, inProgress._id);
    assert.equal(moveRes.body.card.labels.length, 1);

    // Assign member + set overdue due date -> triggers assignment + overdue notifications
    await ownerAgent.patch(`/api/cards/${card._id}`).send({
      members: [member._id],
      dueDate: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    });

    const memberNotifs = await memberAgent.get('/api/notifications');
    assert.equal(memberNotifs.status, 200);
    assert.ok(memberNotifs.body.notifications.some((n) => n.type === 'assignment'));
    assert.ok(memberNotifs.body.notifications.some((n) => n.type === 'overdue'));

    await memberAgent.post('/api/notifications/mark-all-read');
    const afterMark = await memberAgent.get('/api/notifications?unreadOnly=true');
    assert.equal(afterMark.body.unreadCount, 0);
  });

  it('seeds demo users, 9 workflow lists, sample cards, and enabled New To Do Card Automation cleanly', async () => {
    const result = await runSeed({ forceReset: true, silent: true });
    assert.equal(result.board.title, 'General Business CRM – Development');

    const lists = await List.find({ board: result.board._id, isArchived: false }).sort({
      position: 1,
    });
    assert.equal(lists.length, 9);
    assert.deepEqual(
      lists.map((l) => l.title),
      [
        'Project Requirements',
        'Product Backlog',
        'To Do',
        'In Progress',
        'Code Review',
        'Testing',
        'Bug Fixing',
        'Completed',
        'On Hold',
      ]
    );

    const rules = await AutomationRule.find({ board: result.board._id });
    assert.equal(rules.length, 1);
    assert.equal(rules[0].name, 'New To Do Card Automation');
    assert.equal(rules[0].enabled, true);

    const logs = await AutomationLog.find({ board: result.board._id });
    assert.equal(logs.length, 1);
  });

  it('executes Card buttons, Board buttons, Due date rules, Scheduled rules, and generates CRM automation reports', async () => {
    const { agent: ownerAgent, user: owner } = await registerAgent('Admin', 'admin-crm@example.com');

    const boardRes = await ownerAgent
      .post('/api/boards')
      .send({ title: 'General Business CRM – Development' });
    const boardId = boardRes.body.board._id;

    const todo = (await ownerAgent.post('/api/lists').send({ boardId, title: 'To Do' })).body.list;
    const doing = (await ownerAgent.post('/api/lists').send({ boardId, title: 'Doing' })).body.list;
    const done = (await ownerAgent.post('/api/lists').send({ boardId, title: 'Done' })).body.list;

    // 1. Card added to member rule
    await ownerAgent.post(`/api/boards/${boardId}/automations`).send({
      name: 'Auto-Schedule Assigned Card',
      category: 'rule',
      enabled: true,
      trigger: { event: 'card_added_to_member', listName: '' },
      actions: [
        { type: 'set_due_date_days', payload: { days: 5 } },
        { type: 'post_comment', payload: { text: 'I got this!' } },
      ],
    });

    const cardA = (
      await ownerAgent.post('/api/cards').send({ listId: todo._id, title: 'TEST-001 – New To Do Automation' })
    ).body.card;
    const cardB = (
      await ownerAgent.post('/api/cards').send({
        listId: todo._id,
        title: 'TEST-010 – With Due Date',
      })
    ).body.card;

    // Assigning member triggers card_added_to_member rule
    await ownerAgent.patch(`/api/cards/${cardA._id}`).send({ members: [owner._id] });
    const detailA = await ownerAgent.get(`/api/cards/${cardA._id}`);
    assert.ok(detailA.body.card.dueDate);
    assert.equal(detailA.body.comments[0].text, 'I got this!');

    // Make cardB due soon (within 2h window) and test due_date_before automation
    await ownerAgent.patch(`/api/cards/${cardB._id}`).send({
      dueDate: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    });

    const dueRuleRes = await ownerAgent.post(`/api/boards/${boardId}/automations`).send({
      name: 'Due Soon Red Label',
      category: 'due_date',
      enabled: true,
      trigger: {
        event: 'due_date_before',
        listName: '',
        schedule: { offsetValue: 2, offsetUnit: 'hours' },
      },
      actions: [{ type: 'add_label', payload: { color: 'red', name: 'Due Soon' } }],
    });
    assert.equal(dueRuleRes.status, 201);

    const runDueRes = await ownerAgent.post(`/api/automations/${dueRuleRes.body.rule._id}/run`).send({});
    assert.equal(runDueRes.status, 200);
    assert.equal(runDueRes.body.updatedCards.length, 1);
    assert.equal(runDueRes.body.updatedCards[0]._id, cardB._id);

    // 2. Card button: Completed -> move to Done, mark complete, remove due date & members
    const cardBtnRes = await ownerAgent.post(`/api/boards/${boardId}/automations`).send({
      name: 'Completed',
      category: 'card_button',
      enabled: true,
      trigger: { event: 'card_button_click', listName: '' },
      actions: [
        { type: 'move_card', payload: { targetListName: 'Done' } },
        { type: 'mark_due_complete', payload: {} },
        { type: 'remove_due_date', payload: {} },
        { type: 'remove_all_members', payload: {} },
      ],
    });
    assert.equal(cardBtnRes.status, 201);

    const runCardBtnRes = await ownerAgent
      .post(`/api/automations/${cardBtnRes.body.rule._id}/run`)
      .send({ cardId: cardA._id });
    assert.equal(runCardBtnRes.status, 200);
    const updatedA = (await ownerAgent.get(`/api/cards/${cardA._id}`)).body.card;
    assert.equal(updatedA.list, done._id);
    assert.equal(updatedA.isCompleted, true);
    assert.equal(updatedA.dueDate, null);
    assert.equal(updatedA.members.length, 0);

    // 3. Board button & Scheduled batch actions
    const boardBtnRes = await ownerAgent.post(`/api/boards/${boardId}/automations`).send({
      name: 'Pull & Clean Done',
      category: 'board_button',
      enabled: true,
      trigger: { event: 'board_button_click', listName: '' },
      actions: [
        {
          type: 'move_list_cards',
          payload: { sourceListName: 'To Do', targetListName: 'Doing', limit: 1 },
        },
        {
          type: 'create_card_in_list',
          payload: { listName: 'To Do', title: 'Planning Meeting', assignCreator: true },
        },
      ],
    });
    assert.equal(boardBtnRes.status, 201);

    const runBoardBtnRes = await ownerAgent
      .post(`/api/automations/${boardBtnRes.body.rule._id}/run`)
      .send({});
    assert.equal(runBoardBtnRes.status, 200);
    assert.equal(runBoardBtnRes.body.createdCards.length, 1);
    assert.equal(runBoardBtnRes.body.logs[0].status, 'success');

    const doingCards = (await ownerAgent.get(`/api/boards/${boardId}/cards`)).body.cards.filter(
      (c) => c.list === doing._id
    );
    assert.equal(doingCards.length, 1);

    // 4. Reports endpoint (snapshot + due_soon)
    const snapRes = await ownerAgent
      .post(`/api/boards/${boardId}/automations/report`)
      .send({ type: 'snapshot' });
    assert.equal(snapRes.status, 200);
    assert.equal(snapRes.body.report.summary.totalLists, 3);
    assert.equal(snapRes.body.report.summary.completedCards, 1);

    const dueReportRes = await ownerAgent
      .post(`/api/boards/${boardId}/automations/report`)
      .send({ type: 'due_soon' });
    assert.equal(dueReportRes.status, 200);
    assert.equal(dueReportRes.body.report.items.length, 1);
    assert.equal(dueReportRes.body.report.items[0].title, 'TEST-010 – With Due Date');
  });
});
