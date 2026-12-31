import {
  app,
  connectQaDatabase,
  Models,
  registerQaUser,
  request,
  resetQaDatabase,
  teardownQaDatabase,
} from '../setup/qaTestApp.js';

describe('TaskBoard Complete Backend API Suite (All Discovered Endpoints)', () => {
  beforeAll(async () => {
    await connectQaDatabase();
  });

  beforeEach(async () => {
    await resetQaDatabase();
  });

  afterAll(async () => {
    await teardownQaDatabase();
  });

  test('Public endpoints (/health, /auth/providers, /auth/session) and 404 handling', async () => {
    const health = await request(app).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');

    const providers = await request(app).get('/api/auth/providers');
    expect(providers.status).toBe(200);
    expect(providers.body.providers).toHaveProperty('google', false);

    const session = await request(app).get('/api/auth/session');
    expect(session.status).toBe(200);
    expect(session.body.authenticated).toBe(false);

    const missing = await request(app).get('/api/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.body.success).toBe(false);
  });

  test('Auth lifecycle (/register, /login, /me, /refresh, /forgot-password, /reset-password, /logout)', async () => {
    const badReg = await request(app).post('/api/auth/register').send({
      name: '',
      email: 'not-email',
      password: '123',
    });
    expect(badReg.status).toBe(400);

    const { agent, res: regRes, user } = await registerQaUser('API Tester', 'apitester@qa.test');
    expect(regRes.status).toBe(201);
    expect(user.username).toBeTruthy();

    const dupReg = await request(app).post('/api/auth/register').send({
      name: 'Dup',
      email: 'apitester@qa.test',
      password: 'Password123!',
    });
    expect(dupReg.status).toBe(409);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('apitester@qa.test');

    const sessionAuthed = await agent.get('/api/auth/session');
    expect(sessionAuthed.status).toBe(200);
    expect(sessionAuthed.body.authenticated).toBe(true);

    const refreshed = await agent.post('/api/auth/refresh');
    expect(refreshed.status).toBe(200);

    const forgot = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'apitester@qa.test' });
    expect(forgot.status).toBe(200);

    const badReset = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: 'invalid-token-123', password: 'NewPassword123!' });
    expect(badReset.status).toBe(400);

    const out = await agent.post('/api/auth/logout');
    expect(out.status).toBe(200);

    const loggedIn = await agent
      .post('/api/auth/login')
      .send({ email: 'apitester@qa.test', password: 'Password123!' });
    expect(loggedIn.status).toBe(200);
  });

  test('Workspaces API (/api/workspaces CRUD, members, roles, removal)', async () => {
    const { agent: adminAgent } = await registerQaUser('WS Admin', 'wsadmin@qa.test');
    const { user: teammate } = await registerQaUser('WS Member', 'wsmember@qa.test');

    const listRes = await adminAgent.get('/api/workspaces');
    expect(listRes.status).toBe(200);
    expect(listRes.body.workspaces.length).toBeGreaterThanOrEqual(1);

    const created = await adminAgent.post('/api/workspaces').send({
      name: 'QA Product Org',
      shortName: 'qa_product_org',
      visibility: 'public',
    });
    expect(created.status).toBe(201);
    const wsId = created.body.workspace._id;

    const getRes = await adminAgent.get(`/api/workspaces/${wsId}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.workspace.name).toBe('QA Product Org');

    const patchRes = await adminAgent
      .patch(`/api/workspaces/${wsId}`)
      .send({ settings: { aiEnabled: false } });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.workspace.settings.aiEnabled).toBe(false);

    const inviteRes = await adminAgent
      .post(`/api/workspaces/${wsId}/members`)
      .send({ email: teammate.email, role: 'normal' });
    expect(inviteRes.status).toBe(201);

    const promoteRes = await adminAgent
      .patch(`/api/workspaces/${wsId}/members/${teammate._id}`)
      .send({ role: 'admin' });
    expect(promoteRes.status).toBe(200);

    const removeRes = await adminAgent.delete(`/api/workspaces/${wsId}/members/${teammate._id}`);
    expect(removeRes.status).toBe(200);
  });

  test('Boards, Lists, Cards, Checklists, Attachments, Comments, Search, Automations & Notifications APIs', async () => {
    const { agent, user } = await registerQaUser('Board Owner', 'bowner@qa.test');
    const { user: collab } = await registerQaUser('Board Member', 'bmember@qa.test');

    // Create Board + validation failure on empty title
    const badBoard = await agent.post('/api/boards').send({ title: '' });
    expect(badBoard.status).toBe(400);

    const boardRes = await agent.post('/api/boards').send({
      title: 'Full API Test Board',
      visibility: 'private',
    });
    expect(boardRes.status).toBe(201);
    const boardId = boardRes.body.board._id;

    expect((await agent.get('/api/boards')).body.boards.length).toBe(1);
    expect((await agent.get(`/api/boards/${boardId}`)).status).toBe(200);
    expect((await agent.patch(`/api/boards/${boardId}`).send({ title: 'Renamed API Board' })).status).toBe(200);
    expect((await agent.patch(`/api/boards/${boardId}/labels`).send({ color: 'green', name: 'Release' })).status).toBe(200);
    expect((await agent.post(`/api/boards/${boardId}/star`)).status).toBe(200);
    expect((await agent.patch(`/api/boards/${boardId}/star`)).status).toBe(200);

    // Board members & activities
    expect((await agent.post(`/api/boards/${boardId}/members`).send({ email: collab.email })).status).toBe(201);
    expect((await agent.patch(`/api/boards/${boardId}/members/${collab._id}`).send({ role: 'owner' })).status).toBe(200);
    expect((await agent.get(`/api/boards/${boardId}/activities`)).status).toBe(200);

    // Lists CRUD + reorder + sort
    const l1 = (await agent.post('/api/lists').send({ boardId, title: 'To Do' })).body.list;
    const l2 = (await agent.post('/api/lists').send({ boardId, title: 'Doing' })).body.list;
    expect((await agent.get(`/api/boards/${boardId}/lists`)).body.lists.length).toBe(2);
    expect((await agent.patch(`/api/lists/${l1._id}`).send({ color: 'blue', isCollapsed: false })).status).toBe(200);
    expect((await agent.patch(`/api/lists/${l2._id}/reorder`).send({ targetIndex: 0 })).status).toBe(200);

    // Cards + Checklists + Attachments + Comments
    const c1 = (await agent.post('/api/cards').send({ listId: l1._id, title: 'Alpha Task' })).body.card;
    const c2 = (await agent.post('/api/cards').send({ listId: l1._id, title: 'Beta Task' })).body.card;
    expect((await agent.post(`/api/lists/${l1._id}/sort`).send({ sortBy: 'title_asc' })).status).toBe(200);
    expect((await agent.get(`/api/boards/${boardId}/cards`)).body.cards.length).toBe(2);
    expect((await agent.get(`/api/cards/${c1._id}`)).status).toBe(200);
    expect((await agent.patch(`/api/cards/${c1._id}`).send({ coverColor: 'purple', members: [user._id] })).status).toBe(200);
    expect((await agent.patch(`/api/cards/${c1._id}/move`).send({ targetListId: l2._id, targetIndex: 0 })).status).toBe(200);

    // Checklist endpoints
    expect((await agent.post(`/api/cards/${c1._id}/checklist`).send({ title: 'QA Steps' })).status).toBe(201);
    const addItem = await agent.post(`/api/cards/${c1._id}/checklist/items`).send({ text: 'Run checks' });
    expect(addItem.status).toBe(201);
    const itemId = addItem.body.card.checklist.items[0]._id;
    expect((await agent.patch(`/api/cards/${c1._id}/checklist/items/${itemId}`).send({ completed: true })).status).toBe(200);
    expect((await agent.delete(`/api/cards/${c1._id}/checklist/items/${itemId}`)).status).toBe(200);
    expect((await agent.delete(`/api/cards/${c1._id}/checklist`)).status).toBe(200);

    // Attachment endpoints
    const badAttach = await agent.post(`/api/cards/${c1._id}/attachments`).send({ url: 'javascript:alert(1)' });
    expect(badAttach.status).toBe(400);
    const addAttach = await agent.post(`/api/cards/${c1._id}/attachments`).send({
      url: 'https://example.com/spec',
      title: 'API Spec',
    });
    expect(addAttach.status).toBe(201);
    const attId = addAttach.body.card.attachments[0]._id;
    expect((await agent.delete(`/api/cards/${c1._id}/attachments/${attId}`)).status).toBe(200);

    // Comment endpoints
    const addCom = await agent.post(`/api/cards/${c1._id}/comments`).send({ text: 'QA comment' });
    expect(addCom.status).toBe(201);
    const comId = addCom.body.comment._id;
    expect((await agent.get(`/api/cards/${c1._id}/comments`)).body.comments.length).toBe(1);
    expect((await agent.patch(`/api/comments/${comId}`).send({ text: 'Edited QA comment' })).status).toBe(200);
    expect((await agent.delete(`/api/comments/${comId}`)).status).toBe(200);

    // Search endpoint
    const search = await agent.get('/api/boards/search?q=Beta');
    expect(search.status).toBe(200);
    expect(search.body.boards.length + search.body.cards.length).toBeGreaterThanOrEqual(1);

    // Automation endpoints & report
    const ruleRes = await agent.post(`/api/boards/${boardId}/automations`).send({
      name: 'Mark Done Rule',
      category: 'card_button',
      trigger: { event: 'card_button_click' },
      actions: [{ type: 'add_label', payload: { color: 'green', name: 'QA' } }],
    });
    expect(ruleRes.status).toBe(201);
    const ruleId = ruleRes.body.rule._id;
    expect((await agent.get(`/api/boards/${boardId}/automations`)).status).toBe(200);
    expect((await agent.get(`/api/automations/board/${boardId}`)).status).toBe(200);
    expect((await agent.post(`/api/automations/${ruleId}/run`).send({ cardId: c1._id })).status).toBe(200);
    expect((await agent.post(`/api/boards/${boardId}/automations/report`).send({ type: 'snapshot' })).status).toBe(200);
    expect((await agent.patch(`/api/automations/${ruleId}`).send({ enabled: false })).status).toBe(200);

    // Notifications endpoints
    const notifs = await agent.get('/api/notifications');
    expect(notifs.status).toBe(200);
    if (notifs.body.notifications.length > 0) {
      const nid = notifs.body.notifications[0]._id;
      expect((await agent.patch(`/api/notifications/${nid}/read`)).status).toBe(200);
    }
    expect((await agent.post('/api/notifications/mark-all-read')).status).toBe(200);

    // Delete card, list, member, rule, board
    expect((await agent.delete(`/api/cards/${c2._id}`)).status).toBe(200);
    expect((await agent.delete(`/api/lists/${l1._id}`)).status).toBe(200);
    expect((await agent.delete(`/api/boards/${boardId}/members/${collab._id}`)).status).toBe(200);
    expect((await agent.delete(`/api/automations/${ruleId}`)).status).toBe(200);
    expect((await agent.delete(`/api/boards/${boardId}`)).status).toBe(200);
    expect(await Models.Board.countDocuments()).toBe(0);
  });

  test('User Profile, Preferences, Sessions, Export & Applications endpoints (/api/users/me/*)', async () => {
    const { agent } = await registerQaUser('Profile QA', 'prof@qa.test');
    const board = (await agent.post('/api/boards').send({ title: 'User Board' })).body.board;
    const list = (await agent.post('/api/lists').send({ boardId: board._id, title: 'To Do' })).body.list;
    const card = (await agent.post('/api/cards').send({ listId: list._id, title: 'Assigned Card' })).body.card;
    const me = (await agent.get('/api/auth/me')).body.user;
    await agent.patch(`/api/cards/${card._id}`).send({ members: [me._id] });

    const rule = (
      await agent.post(`/api/boards/${board._id}/automations`).send({
        name: 'App Rule',
        category: 'rule',
        trigger: { event: 'card_created_in_list', listName: 'To Do' },
        actions: [{ type: 'add_label', payload: { color: 'blue', name: 'App' } }],
      })
    ).body.rule;

    expect((await agent.patch('/api/users/me/profile').send({ bio: 'Verified QA Bio' })).status).toBe(200);
    expect((await agent.patch('/api/users/me/preferences').send({ colorblindMode: true })).status).toBe(200);
    expect((await agent.get('/api/users/me/activity')).status).toBe(200);
    const cardsRes = await agent.get('/api/users/me/cards');
    expect(cardsRes.status).toBe(200);
    expect(cardsRes.body.cards.length).toBe(1);
    expect((await agent.get('/api/users/me/sessions')).status).toBe(200);
    expect((await agent.post('/api/users/me/sessions/revoke-others')).status).toBe(200);

    const exportRes = await agent.get('/api/users/me/export');
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers['content-type']).toContain('application/json');
    expect(exportRes.headers['content-disposition']).toContain('attachment');

    const apps = await agent.get('/api/users/me/applications');
    expect(apps.status).toBe(200);
    expect((await agent.patch(`/api/users/me/applications/${rule._id}/revoke`)).status).toBe(200);
  });

  test('Invalid IDs, malformed JSON, and missing records return consistent structured JSON errors', async () => {
    const { agent } = await registerQaUser('Error Tester', 'err@qa.test');

    const invalidId = await agent.get('/api/boards/not-a-valid-objectid');
    expect(invalidId.status).toBe(400);
    expect(invalidId.body.success).toBe(false);

    const missingBoard = await agent.get('/api/boards/65f000000000000000000099');
    expect(missingBoard.status).toBe(404);

    const malformed = await agent
      .post('/api/boards')
      .set('Content-Type', 'application/json')
      .send('{"title": broken-json');
    expect(malformed.status).toBe(400);
    expect(malformed.body.message).toContain('Invalid JSON');
  });
});
