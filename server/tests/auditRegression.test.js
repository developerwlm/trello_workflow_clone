import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard_audit_regression_test';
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
const { default: Workspace } = await import('../src/models/Workspace.js');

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

describe('Audit Regression & Security Verification Tests', () => {
  before(async () => {
    await connectDB(process.env.MONGO_URI);
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
    await Promise.all([
      User.syncIndexes(),
      Workspace.syncIndexes(),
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

  it('returns 400 on malformed JSON body and reports db status on /api/health', async () => {
    const healthRes = await request(app).get('/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.database, 'connected');

    const badJsonRes = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "broken');
    assert.equal(badJsonRes.status, 400);
    assert.equal(badJsonRes.body.success, false);
    assert.match(badJsonRes.body.message, /Invalid JSON/i);
  });

  it('enforces workspace boardCreationRestriction even when workspaceId is omitted and enforces guestSharingRestriction', async () => {
    const { agent: adminAgent } = await registerAgent('WS Admin', 'wsadmin@example.com');
    const { agent: normalAgent, user: normalUser } = await registerAgent(
      'WS Normal',
      'wsnormal@example.com'
    );
    const { user: guestUser } = await registerAgent('Guest User', 'guest@example.com');

    // Admin creates primary workspace and invites normalUser
    const wsRes = await adminAgent.get('/api/workspaces');
    const wsId = wsRes.body.workspaces[0]._id;

    await adminAgent.post(`/api/workspaces/${wsId}/members`).send({
      email: normalUser.email,
      role: 'normal',
    });

    await adminAgent.patch(`/api/workspaces/${wsId}`).send({
      settings: {
        boardCreationRestriction: 'admin_only',
        guestSharingRestriction: 'admin_only',
      },
    });

    // Normal user cannot bypass admin_only board creation by omitting workspaceId
    const blockedNoWsId = await normalAgent.post('/api/boards').send({
      title: 'Bypass Attempt',
    });
    assert.equal(blockedNoWsId.status, 403);

    // Admin creates board and adds normalUser as board member
    const boardRes = await adminAgent.post('/api/boards').send({
      title: 'Controlled Board',
      workspaceId: wsId,
    });
    assert.equal(boardRes.status, 201);
    const boardId = boardRes.body.board._id;

    await adminAgent.post(`/api/boards/${boardId}/members`).send({
      email: normalUser.email,
      role: 'member',
    });

    // Normal board member cannot invite external guest when guestSharingRestriction is admin_only
    const blockedGuestInvite = await normalAgent
      .post(`/api/boards/${boardId}/members`)
      .send({ email: guestUser.email, role: 'member' });
    assert.equal(blockedGuestInvite.status, 403);

    // Workspace admin CAN invite external guest
    const allowedGuestInvite = await adminAgent
      .post(`/api/boards/${boardId}/members`)
      .send({ email: guestUser.email, role: 'member' });
    assert.equal(allowedGuestInvite.status, 201);
  });

  it('prevents moving/reordering archived items, sorts lists via /sort, and cleans up orphaned card records on deleteList', async () => {
    const { agent, user } = await registerAgent('Owner', 'owner@example.com');
    const boardRes = await agent.post('/api/boards').send({ title: 'Cleanup & Sort Board' });
    const boardId = boardRes.body.board._id;
    const beforeUpdatedAt = boardRes.body.board.updatedAt;

    // Viewing board does not spuriously bump board.updatedAt
    await new Promise((r) => setTimeout(r, 20));
    const viewRes = await agent.get(`/api/boards/${boardId}`);
    assert.equal(viewRes.status, 200);
    assert.equal(viewRes.body.board.updatedAt, beforeUpdatedAt);

    const l1 = (await agent.post('/api/lists').send({ boardId, title: 'List One' })).body.list;
    const l2 = (await agent.post('/api/lists').send({ boardId, title: 'List Two' })).body.list;

    const c1 = (await agent.post('/api/cards').send({ listId: l1._id, title: 'Zeta Task' })).body
      .card;
    const c2 = (await agent.post('/api/cards').send({ listId: l1._id, title: 'Alpha Task' })).body
      .card;

    // Sort List One alphabetically via single endpoint
    const sortRes = await agent
      .post(`/api/lists/${l1._id}/sort`)
      .send({ sortBy: 'title_asc' });
    assert.equal(sortRes.status, 200);
    assert.deepEqual(
      sortRes.body.cards.map((c) => c.title),
      ['Alpha Task', 'Zeta Task']
    );

    // Add comment and notification tied to c1, then delete List One
    await agent.post(`/api/cards/${c1._id}/comments`).send({ text: 'Comment to clean up' });
    await agent.patch(`/api/cards/${c1._id}`).send({
      members: [user._id],
      dueDate: new Date(Date.now() - 3600000).toISOString(),
    });

    // Concurrent due-date notification syncs do not create duplicate overdue notifications
    await Promise.all([
      agent.get('/api/notifications'),
      agent.get('/api/notifications'),
    ]);
    const overdueCount = await Notification.countDocuments({
      recipient: user._id,
      card: c1._id,
      type: 'overdue',
    });
    assert.equal(overdueCount, 1);

    // Archived card cannot be moved
    await agent.patch(`/api/cards/${c2._id}`).send({ isArchived: true });
    const moveArchivedCard = await agent
      .patch(`/api/cards/${c2._id}/move`)
      .send({ targetListId: l2._id, targetIndex: 0 });
    assert.equal(moveArchivedCard.status, 400);

    // Archived list cannot be reordered
    await agent.patch(`/api/lists/${l2._id}`).send({ isArchived: true });
    const reorderArchivedList = await agent
      .patch(`/api/lists/${l2._id}/reorder`)
      .send({ targetIndex: 0 });
    assert.equal(reorderArchivedList.status, 400);

    // Deleting List One removes cards, comments, and card notifications
    const delListRes = await agent.delete(`/api/lists/${l1._id}`);
    assert.equal(delListRes.status, 200);
    assert.equal(await Card.countDocuments({ list: l1._id }), 0);
    assert.equal(await Comment.countDocuments({ card: c1._id }), 0);
    assert.equal(await Notification.countDocuments({ card: c1._id }), 0);

    // Activity endpoint also returns workspaces list
    const actRes = await agent.get('/api/users/me/activity');
    assert.equal(actRes.status, 200);
    assert.ok(Array.isArray(actRes.body.workspaces));
    assert.ok(actRes.body.workspaces.length >= 1);
  });

  it('reports session state via GET /api/auth/session without 401 errors', async () => {
    // 1. Unauthenticated caller gets 200 with authenticated: false
    const anonRes = await request(app).get('/api/auth/session');
    assert.equal(anonRes.status, 200);
    assert.equal(anonRes.body.success, true);
    assert.equal(anonRes.body.authenticated, false);
    assert.equal(anonRes.body.hasRefreshCookie, false);
    assert.equal(anonRes.body.user, null);

    // 2. Authenticated caller gets authenticated: true and user payload
    const agent = request.agent(app);
    const regRes = await agent.post('/api/auth/register').send({
      name: 'Session Tester',
      email: 'sessiontest@example.com',
      password: 'Password123!',
    });
    assert.equal(regRes.status, 201);

    const authedRes = await agent.get('/api/auth/session');
    assert.equal(authedRes.status, 200);
    assert.equal(authedRes.body.authenticated, true);
    assert.equal(authedRes.body.hasRefreshCookie, true);
    assert.equal(authedRes.body.user.email, 'sessiontest@example.com');

    // 3. Caller with only refresh cookie gets authenticated: false, hasRefreshCookie: true
    const setCookies = regRes.headers['set-cookie'] || [];
    const refreshCookie = setCookies.find((c) => /refresh/i.test(c));
    assert.ok(refreshCookie, 'Expected refresh cookie on register');
    const refreshOnlyRes = await request(app)
      .get('/api/auth/session')
      .set('Cookie', refreshCookie.split(';')[0]);
    assert.equal(refreshOnlyRes.status, 200);
    assert.equal(refreshOnlyRes.body.authenticated, false);
    assert.equal(refreshOnlyRes.body.hasRefreshCookie, true);
    assert.equal(refreshOnlyRes.body.user, null);
  });

  it('syncs board labels on PATCH /api/boards/:id/labels and validates forgot/reset password', async () => {
    const { agent } = await registerAgent('Label Tester', 'labeltester@example.com');

    const bRes = await agent.post('/api/boards').send({ title: 'Labels Board' });
    assert.equal(bRes.status, 201);
    const board = bRes.body.board;
    assert.ok(Array.isArray(board.labels) && board.labels.length > 0);

    const listRes = await agent.post('/api/lists').send({ boardId: board._id, title: 'Backlog' });
    assert.equal(listRes.status, 201);
    const cardRes = await agent
      .post('/api/cards')
      .send({ listId: listRes.body.list._id, title: 'Label Sync Card' });
    assert.equal(cardRes.status, 201);
    await agent
      .patch(`/api/cards/${cardRes.body.card._id}`)
      .send({ labels: [{ color: 'green', name: 'Old Label' }] });

    const patchLabelsRes = await agent
      .patch(`/api/boards/${board._id}/labels`)
      .send({ color: 'green', name: 'Critical Bug' });
    assert.equal(patchLabelsRes.status, 200);
    const syncedBoardLabel = patchLabelsRes.body.board.labels.find((l) => l.color === 'green');
    assert.ok(syncedBoardLabel);
    assert.equal(syncedBoardLabel.name, 'Critical Bug');

    const refreshedCard = await Card.findById(cardRes.body.card._id);
    assert.equal(refreshedCard.labels[0].name, 'Critical Bug');

    // Forgot password validation & non-leaking success
    const badForgot = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'not-an-email' });
    assert.equal(badForgot.status, 400);

    const okForgot = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'labeltester@example.com' });
    assert.equal(okForgot.status, 200);
    assert.equal(okForgot.body.success, true);
    assert.equal(okForgot.body.resetToken, undefined);

    // Reset password rejects invalid token
    const badReset = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: 'invalid-token-12345', password: 'NewPassword123!' });
    assert.equal(badReset.status, 400);
  });
});
