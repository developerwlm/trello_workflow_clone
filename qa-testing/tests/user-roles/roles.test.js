import {
  app,
  connectQaDatabase,
  registerQaUser,
  request,
  resetQaDatabase,
  teardownQaDatabase,
} from '../setup/qaTestApp.js';

describe('TaskBoard User Roles & Backend RBAC Matrix Suite', () => {
  beforeAll(async () => {
    await connectQaDatabase();
  });

  beforeEach(async () => {
    await resetQaDatabase();
  });

  afterAll(async () => {
    await teardownQaDatabase();
  });

  test('Enforces permissions across Board Owner, Board Member, External Guest, and Unauthenticated Visitor', async () => {
    const { agent: ownerAgent, user: owner } = await registerQaUser('Owner Role', 'owner_r@qa.test');
    const { agent: memberAgent, user: member } = await registerQaUser('Member Role', 'member_r@qa.test');
    const { agent: outsiderAgent } = await registerQaUser('Outsider Role', 'outsider_r@qa.test');
    const { agent: guestAgent, user: guest } = await registerQaUser('Guest Role', 'guest_r@qa.test');

    // Unauthenticated blocked across protected APIs
    expect((await request(app).get('/api/boards')).status).toBe(401);
    expect((await request(app).get('/api/workspaces')).status).toBe(401);
    expect((await request(app).post('/api/boards').send({ title: 'NoAuth' })).status).toBe(401);

    const board = (await ownerAgent.post('/api/boards').send({ title: 'RBAC Matrix Board' })).body.board;
    const list = (await ownerAgent.post('/api/lists').send({ boardId: board._id, title: 'To Do' })).body.list;
    const card = (await ownerAgent.post('/api/cards').send({ listId: list._id, title: 'Owner Card' })).body.card;
    const ownerComment = (await ownerAgent.post(`/api/cards/${card._id}/comments`).send({ text: 'Owner note' })).body.comment;

    await ownerAgent.post(`/api/boards/${board._id}/members`).send({ email: member.email, role: 'member' });
    await ownerAgent.post(`/api/boards/${board._id}/members`).send({ email: guest.email, role: 'member' });

    // Member CAN view board, add cards, and comment
    expect((await memberAgent.get(`/api/boards/${board._id}`)).status).toBe(200);
    expect((await memberAgent.post('/api/cards').send({ listId: list._id, title: 'Member Card' })).status).toBe(201);

    // Member CANNOT delete board, promote owners, remove members, or edit owner comments
    expect((await memberAgent.delete(`/api/boards/${board._id}`)).status).toBe(403);
    expect((await memberAgent.post(`/api/boards/${board._id}/members`).send({ email: 'other@qa.test', role: 'owner' })).status).toBe(403);
    expect((await memberAgent.patch(`/api/boards/${board._id}/members/${owner._id}`).send({ role: 'member' })).status).toBe(403);
    expect((await memberAgent.delete(`/api/boards/${board._id}/members/${owner._id}`)).status).toBe(403);
    expect((await memberAgent.patch(`/api/comments/${ownerComment._id}`).send({ text: 'Tamper' })).status).toBe(403);
    expect((await memberAgent.delete(`/api/comments/${ownerComment._id}`)).status).toBe(403);

    // Outsider CANNOT view or modify board, list, card, or comment
    expect((await outsiderAgent.get(`/api/boards/${board._id}`)).status).toBe(403);
    expect((await outsiderAgent.patch(`/api/cards/${card._id}`).send({ title: 'Steal' })).status).toBe(403);
    expect((await outsiderAgent.delete(`/api/lists/${list._id}`)).status).toBe(403);

    // Guest has access to shared board, but NOT Owner's Workspace
    const ownerWs = (await ownerAgent.get('/api/workspaces')).body.workspaces[0];
    expect((await guestAgent.get(`/api/boards/${board._id}`)).status).toBe(200);
    expect((await guestAgent.get(`/api/workspaces/${ownerWs._id}`)).status).toBe(403);
    expect((await guestAgent.patch(`/api/workspaces/${ownerWs._id}`).send({ name: 'Hijack' })).status).toBe(403);

    // Owner CAN delete member comment and finally delete board
    const memberCom = (await memberAgent.post(`/api/cards/${card._id}/comments`).send({ text: 'Member note' })).body.comment;
    expect((await ownerAgent.delete(`/api/comments/${memberCom._id}`)).status).toBe(200);
    expect((await ownerAgent.delete(`/api/boards/${board._id}`)).status).toBe(200);
  });

  test('Enforces Workspace Admin vs Normal Member restrictions and last-admin protection', async () => {
    const { agent: adminAgent, user: admin } = await registerQaUser('WS Admin', 'wsa@qa.test');
    const { agent: normalAgent, user: normal } = await registerQaUser('WS Normal', 'wsn@qa.test');

    const ws = (
      await adminAgent.post('/api/workspaces').send({
        name: 'Strict Policy Workspace',
      })
    ).body.workspace;

    await adminAgent.post(`/api/workspaces/${ws._id}/members`).send({
      email: normal.email,
      role: 'normal',
    });

    await adminAgent.patch(`/api/workspaces/${ws._id}`).send({
      settings: {
        boardCreationRestriction: 'admin_only',
        boardDeletionRestriction: 'admin_only',
      },
    });

    // Normal member blocked from modifying settings, inviting, or creating restricted boards
    expect((await normalAgent.patch(`/api/workspaces/${ws._id}`).send({ name: 'Hack' })).status).toBe(403);
    expect((await normalAgent.post(`/api/workspaces/${ws._id}/members`).send({ email: 'invited_by_normal@qa.test' })).status).toBe(403);
    expect((await normalAgent.post('/api/boards').send({ title: 'Blocked', workspaceId: ws._id })).status).toBe(403);

    // Admin CANNOT demote or remove sole admin
    expect((await adminAgent.patch(`/api/workspaces/${ws._id}/members/${admin._id}`).send({ role: 'normal' })).status).toBe(400);
    expect((await adminAgent.delete(`/api/workspaces/${ws._id}/members/${admin._id}`)).status).toBe(400);
  });
});
