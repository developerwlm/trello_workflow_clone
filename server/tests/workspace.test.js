import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard_workspace_test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_characters_minimum_key';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_characters_minimum_key';
process.env.CLIENT_URL = 'http://localhost:5173';

const { default: createApp } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { default: Board } = await import('../src/models/Board.js');
const { default: Card } = await import('../src/models/Card.js');
const { default: List } = await import('../src/models/List.js');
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

describe('Workspaces, Board Visibility & Global Search Integration Tests', () => {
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
    ]);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDB();
  });

  it('auto-creates personal workspace, creates custom workspaces, updates settings, and enforces member roles', async () => {
    const { agent: ownerAgent, user: owner } = await registerAgent('Owner One', 'owner1@example.com');
    const { agent: memberAgent, user: member } = await registerAgent('Member Two', 'member2@example.com');

    // Auto-provisions default workspace on GET /api/workspaces
    const listRes = await ownerAgent.get('/api/workspaces');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.workspaces.length, 1);
    const defaultWs = listRes.body.workspaces[0];
    assert.equal(defaultWs.name, 'TaskBoard Workspace');
    assert.equal(defaultWs.myRole, 'admin');

    // Create a second custom workspace
    const createRes = await ownerAgent.post('/api/workspaces').send({
      name: 'Engineering Hub',
      shortName: 'eng_hub',
      website: 'https://engineering.example.com',
      description: 'Core platform delivery workspace',
      visibility: 'public',
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.workspace.shortName, 'eng_hub');
    assert.equal(createRes.body.workspace.visibility, 'public');
    const engWsId = createRes.body.workspace._id;

    // Update workspace details & settings
    const patchRes = await ownerAgent.patch(`/api/workspaces/${engWsId}`).send({
      name: 'Engineering & Platform',
      settings: {
        aiEnabled: false,
        boardCreationRestriction: 'admin_only',
        boardDeletionRestriction: 'admin_only',
      },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.workspace.name, 'Engineering & Platform');
    assert.equal(patchRes.body.workspace.settings.aiEnabled, false);
    assert.equal(patchRes.body.workspace.settings.boardCreationRestriction, 'admin_only');

    // Invite member as normal user
    const inviteRes = await ownerAgent.post(`/api/workspaces/${engWsId}/members`).send({
      email: member.email,
      role: 'normal',
    });
    assert.equal(inviteRes.status, 201);
    assert.equal(inviteRes.body.workspace.members.length, 2);

    // Normal member cannot create board when admin_only
    const blockedBoardRes = await memberAgent.post('/api/boards').send({
      title: 'Blocked Normal Board',
      workspaceId: engWsId,
      visibility: 'workspace',
    });
    assert.equal(blockedBoardRes.status, 403);

    // Normal member cannot change workspace settings
    const blockedPatch = await memberAgent.patch(`/api/workspaces/${engWsId}`).send({
      name: 'Hacked Name',
    });
    assert.equal(blockedPatch.status, 403);

    // Last-admin protection prevents owner demoting self while sole admin
    const lastAdminRes = await ownerAgent
      .patch(`/api/workspaces/${engWsId}/members/${owner._id}`)
      .send({ role: 'normal' });
    assert.equal(lastAdminRes.status, 400);

    // Promote member -> admin, verify success
    const promoteRes = await ownerAgent
      .patch(`/api/workspaces/${engWsId}/members/${member._id}`)
      .send({ role: 'admin' });
    assert.equal(promoteRes.status, 200);
    const updatedMember = promoteRes.body.workspace.members.find(
      (m) => m.user._id === member._id
    );
    assert.equal(updatedMember.role, 'admin');

    // Member removes self cleanly (not last admin anymore)
    const leaveRes = await memberAgent.delete(
      `/api/workspaces/${engWsId}/members/${member._id}`
    );
    assert.equal(leaveRes.status, 200);
    assert.equal(leaveRes.body.workspace.members.length, 1);
  });

  it('creates boards with visibility and returns matching boards & cards in global search', async () => {
    const { agent } = await registerAgent('Search User', 'search@example.com');
    const wsRes = await agent.get('/api/workspaces');
    const wsId = wsRes.body.workspaces[0]._id;

    const boardRes = await agent.post('/api/boards').send({
      title: 'CRM Sales Pipeline',
      visibility: 'private',
      workspaceId: wsId,
    });
    assert.equal(boardRes.status, 201);
    assert.equal(boardRes.body.board.visibility, 'private');

    const listRes = await agent.post('/api/lists').send({
      boardId: boardRes.body.board._id,
      title: 'Backlog',
    });
    assert.equal(listRes.status, 201);

    await agent.post('/api/cards').send({
      listId: listRes.body.list._id,
      title: 'Quarterly CRM Audit Task',
    });

    const searchRes = await agent.get('/api/boards/search?q=CRM');
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.boards.length, 1);
    assert.equal(searchRes.body.boards[0].title, 'CRM Sales Pipeline');
    assert.equal(searchRes.body.cards.length, 1);
    assert.equal(searchRes.body.cards[0].title, 'Quarterly CRM Audit Task');
  });

  it('notifies external guest and returns shared board with workspace & owner details when board is shared', async () => {
    const { agent: ownerAgent } = await registerAgent('Owner User', 'owner_share@example.com');
    const { agent: guestAgent, user: guest } = await registerAgent(
      'Guest User',
      'guest_share@example.com'
    );

    await ownerAgent.get('/api/workspaces');
    await guestAgent.get('/api/workspaces');

    const boardRes = await ownerAgent.post('/api/boards').send({
      title: 'Shared Cross-Workspace CRM',
    });
    assert.equal(boardRes.status, 201);

    const shareRes = await ownerAgent
      .post(`/api/boards/${boardRes.body.board._id}/members`)
      .send({ email: guest.email, role: 'member' });
    assert.equal(shareRes.status, 201);

    const guestBoardsRes = await guestAgent.get('/api/boards?archived=false');
    assert.equal(guestBoardsRes.status, 200);
    const sharedBoard = guestBoardsRes.body.boards.find(
      (b) => b._id === boardRes.body.board._id
    );
    assert.ok(sharedBoard);
    assert.equal(sharedBoard.owner.email, 'owner_share@example.com');
    assert.equal(sharedBoard.workspace.name, 'TaskBoard Workspace');

    const notifsRes = await guestAgent.get('/api/notifications');
    assert.equal(notifsRes.status, 200);
    assert.ok(notifsRes.body.notifications.some((n) => n.type === 'board_invite'));
  });

  it('creates white_template & sandal_template boards with To Do / In Progress / Done lists and persists white & sandal UI themes', async () => {
    const { agent } = await registerAgent('Theme Tester', 'themes@example.com');

    const whiteBoardRes = await agent.post('/api/boards').send({
      title: 'Clean White Board',
      template: 'white_template',
    });
    assert.equal(whiteBoardRes.status, 201);
    assert.equal(whiteBoardRes.body.board.background, '#FFFFFF');

    const whiteListsRes = await agent.get(`/api/boards/${whiteBoardRes.body.board._id}/lists`);
    assert.equal(whiteListsRes.status, 200);
    assert.deepEqual(
      whiteListsRes.body.lists.map((l) => l.title),
      ['To Do', 'In Progress', 'Done']
    );

    const sandalBoardRes = await agent.post('/api/boards').send({
      title: 'Warm Sandal Board',
      template: 'sandal_template',
    });
    assert.equal(sandalBoardRes.status, 201);
    assert.equal(
      sandalBoardRes.body.board.background,
      'linear-gradient(135deg, #FAF3E8 0%, #EBD7BC 100%)'
    );

    const sandalListsRes = await agent.get(`/api/boards/${sandalBoardRes.body.board._id}/lists`);
    assert.equal(sandalListsRes.status, 200);
    assert.deepEqual(
      sandalListsRes.body.lists.map((l) => l.title),
      ['To Do', 'In Progress', 'Done']
    );

    const prefWhiteRes = await agent
      .patch('/api/users/me/preferences')
      .send({ theme: 'white' });
    assert.equal(prefWhiteRes.status, 200);
    assert.equal(prefWhiteRes.body.user.preferences.theme, 'white');

    const prefSandalRes = await agent
      .patch('/api/users/me/preferences')
      .send({ theme: 'sandal' });
    assert.equal(prefSandalRes.status, 200);
    assert.equal(prefSandalRes.body.user.preferences.theme, 'sandal');

    const meRes = await agent.get('/api/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.preferences.theme, 'sandal');
  });
});
