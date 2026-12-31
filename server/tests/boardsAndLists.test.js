import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard_phase2_test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_characters_minimum_key';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_characters_minimum_key';
process.env.CLIENT_URL = 'http://localhost:5173';

const { default: createApp } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { default: Board } = await import('../src/models/Board.js');
const { default: List } = await import('../src/models/List.js');
const { default: User } = await import('../src/models/User.js');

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

describe('Phase 2: Boards, Membership RBAC & Lists Integration Tests', () => {
  before(async () => {
    await connectDB(process.env.MONGO_URI);
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
    await Promise.all([User.syncIndexes(), Board.syncIndexes(), List.syncIndexes()]);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDB();
  });

  it('creates, stars, updates, archives, restores, and lists boards per member', async () => {
    const { agent: ownerAgent } = await registerAgent('Owner One', 'owner@example.com');
    const { agent: outsiderAgent } = await registerAgent('Outsider', 'outsider@example.com');

    const createRes = await ownerAgent.post('/api/boards').send({
      title: 'General Business CRM – Development',
      background: '#0079BF',
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.board.title, 'General Business CRM – Development');
    assert.equal(createRes.body.board.myRole, 'owner');
    const boardId = createRes.body.board._id;

    // Star toggle
    const starRes = await ownerAgent.post(`/api/boards/${boardId}/star`);
    assert.equal(starRes.status, 200);
    assert.equal(starRes.body.isStarred, true);

    // Outsider cannot read board (403) and does not see it in listBoards
    const outsiderRead = await outsiderAgent.get(`/api/boards/${boardId}`);
    assert.equal(outsiderRead.status, 403);

    const outsiderList = await outsiderAgent.get('/api/boards');
    assert.equal(outsiderList.status, 200);
    assert.equal(outsiderList.body.boards.length, 0);

    // Archive & restore board
    const archiveRes = await ownerAgent
      .patch(`/api/boards/${boardId}`)
      .send({ isArchived: true });
    assert.equal(archiveRes.status, 200);
    assert.equal(archiveRes.body.board.isArchived, true);

    const activeBoards = await ownerAgent.get('/api/boards');
    assert.equal(activeBoards.body.boards.length, 0);

    const archivedBoards = await ownerAgent.get('/api/boards?archived=true');
    assert.equal(archivedBoards.body.boards.length, 1);

    const restoreRes = await ownerAgent
      .patch(`/api/boards/${boardId}`)
      .send({ isArchived: false });
    assert.equal(restoreRes.status, 200);
    assert.equal(restoreRes.body.board.isArchived, false);
  });

  it('enforces owner vs member RBAC across invite, role update, member removal, and board deletion', async () => {
    const { agent: ownerAgent, user: owner } = await registerAgent('Owner', 'owner@example.com');
    const { agent: memberAgent, user: member } = await registerAgent('Member', 'member@example.com');
    const { user: thirdUser } = await registerAgent('Third', 'third@example.com');
    const { agent: outsiderAgent } = await registerAgent('Outsider', 'outsider@example.com');

    const createRes = await ownerAgent.post('/api/boards').send({ title: 'Team Board' });
    const boardId = createRes.body.board._id;

    // Invite member
    const inviteRes = await ownerAgent.post(`/api/boards/${boardId}/members`).send({
      email: member.email,
      role: 'member',
    });
    assert.equal(inviteRes.status, 201);
    assert.equal(inviteRes.body.board.members.length, 2);

    // Member cannot invite as owner, change roles, remove members, or delete board
    const memberInviteOwner = await memberAgent.post(`/api/boards/${boardId}/members`).send({
      email: thirdUser.email,
      role: 'owner',
    });
    assert.equal(memberInviteOwner.status, 403);

    const memberRoleChange = await memberAgent
      .patch(`/api/boards/${boardId}/members/${owner._id}`)
      .send({ role: 'member' });
    assert.equal(memberRoleChange.status, 403);

    const memberRemove = await memberAgent.delete(
      `/api/boards/${boardId}/members/${owner._id}`
    );
    assert.equal(memberRemove.status, 403);

    const memberDeleteBoard = await memberAgent.delete(`/api/boards/${boardId}`);
    assert.equal(memberDeleteBoard.status, 403);

    const outsiderCreateList = await outsiderAgent.post('/api/lists').send({
      boardId,
      title: 'Hacked List',
    });
    assert.equal(outsiderCreateList.status, 403);

    // Owner cannot remove/demote the last owner
    const demoteLastOwner = await ownerAgent
      .patch(`/api/boards/${boardId}/members/${owner._id}`)
      .send({ role: 'member' });
    assert.equal(demoteLastOwner.status, 400);

    // Owner can promote member, then remove member, and finally delete board
    const promoteRes = await ownerAgent
      .patch(`/api/boards/${boardId}/members/${member._id}`)
      .send({ role: 'owner' });
    assert.equal(promoteRes.status, 200);

    const removeRes = await ownerAgent.delete(`/api/boards/${boardId}/members/${member._id}`);
    assert.equal(removeRes.status, 200);
    assert.equal(removeRes.body.board.members.length, 1);

    const deleteRes = await ownerAgent.delete(`/api/boards/${boardId}`);
    assert.equal(deleteRes.status, 200);
  });

  it('creates, renames, collapses, archives, restores, and reorders lists with automatic rebalancing', async () => {
    const { agent: ownerAgent } = await registerAgent('Owner', 'owner@example.com');
    const createRes = await ownerAgent.post('/api/boards').send({ title: 'Workflow Board' });
    const boardId = createRes.body.board._id;

    const l1 = await ownerAgent.post('/api/lists').send({ boardId, title: 'To Do' });
    const l2 = await ownerAgent.post('/api/lists').send({ boardId, title: 'In Progress' });
    const l3 = await ownerAgent.post('/api/lists').send({ boardId, title: 'Completed' });

    assert.equal(l1.body.list.position, 1000);
    assert.equal(l2.body.list.position, 2000);
    assert.equal(l3.body.list.position, 3000);

    // Collapse & rename
    const patchRes = await ownerAgent
      .patch(`/api/lists/${l2.body.list._id}`)
      .send({ title: 'Doing', isCollapsed: true });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.list.title, 'Doing');
    assert.equal(patchRes.body.list.isCollapsed, true);

    // Reorder l3 to index 1 (between l1=1000 and l2=2000 -> 1500)
    const reorderRes = await ownerAgent
      .patch(`/api/lists/${l3.body.list._id}/reorder`)
      .send({ targetIndex: 1 });
    assert.equal(reorderRes.status, 200);
    assert.equal(reorderRes.body.list.position, 1500);
    assert.deepEqual(
      reorderRes.body.lists.map((item) => item.title),
      ['To Do', 'Completed', 'Doing']
    );

    // Archive and restore list
    const archiveList = await ownerAgent
      .patch(`/api/lists/${l3.body.list._id}`)
      .send({ isArchived: true });
    assert.equal(archiveList.body.list.isArchived, true);

    const activeLists = await ownerAgent.get(`/api/boards/${boardId}/lists`);
    assert.equal(activeLists.body.lists.length, 2);

    const archivedLists = await ownerAgent.get(`/api/boards/${boardId}/lists?archived=true`);
    assert.equal(archivedLists.body.lists.length, 1);

    // Force tiny gap to verify automatic rebalance
    await List.updateOne({ _id: l1.body.list._id }, { $set: { position: 1000 } });
    await List.updateOne({ _id: l2.body.list._id }, { $set: { position: 1000.0005 } });
    const restoreRes = await ownerAgent
      .patch(`/api/lists/${l3.body.list._id}`)
      .send({ isArchived: false });
    assert.equal(restoreRes.status, 200);

    const rebalanceRes = await ownerAgent
      .patch(`/api/lists/${l3.body.list._id}/reorder`)
      .send({ targetIndex: 1 });
    assert.equal(rebalanceRes.status, 200);
    assert.equal(rebalanceRes.body.rebalanced, true);
    assert.deepEqual(
      rebalanceRes.body.lists.map((item) => item.position),
      [1000, 2000, 3000]
    );

    // Activity entries recorded
    const actRes = await ownerAgent.get(`/api/boards/${boardId}/activities`);
    assert.equal(actRes.status, 200);
    assert.ok(actRes.body.activities.length >= 4);
  });

  it('supports list color tints, card cover colors, and board templates', async () => {
    const { agent: ownerAgent } = await registerAgent('Template Owner', 'tpl@example.com');

    const tplBoardRes = await ownerAgent.post('/api/boards').send({
      title: 'My Trello board',
      template: 'personal_tracker',
    });
    assert.equal(tplBoardRes.status, 201);
    const boardId = tplBoardRes.body.board._id;

    const boardRes = await ownerAgent.get(`/api/boards/${boardId}`);
    assert.equal(boardRes.status, 200);
    assert.equal(boardRes.body.lists.length, 4);
    assert.deepEqual(
      boardRes.body.lists.map((l) => [l.title, l.color]),
      [
        ['Inbox / Guide', 'purple'],
        ['Today', 'yellow'],
        ['This Week', 'green'],
        ['Later', 'gray'],
      ]
    );
    assert.equal(boardRes.body.cards.length, 2);

    // Update list color & card coverColor
    const todayListId = boardRes.body.lists[1]._id;
    const colorRes = await ownerAgent
      .patch(`/api/lists/${todayListId}`)
      .send({ color: 'blue' });
    assert.equal(colorRes.status, 200);
    assert.equal(colorRes.body.list.color, 'blue');

    const cardId = boardRes.body.cards[0]._id;
    const coverRes = await ownerAgent
      .patch(`/api/cards/${cardId}`)
      .send({ coverColor: 'green' });
    assert.equal(coverRes.status, 200);
    assert.equal(coverRes.body.card.coverColor, 'green');
  });
});
