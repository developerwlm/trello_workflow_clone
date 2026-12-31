import {
  app,
  connectQaDatabase,
  registerQaUser,
  request,
  resetQaDatabase,
  teardownQaDatabase,
} from '../setup/qaTestApp.js';

describe('TaskBoard Regression Suite (Previously Resolved Defects)', () => {
  beforeAll(async () => {
    await connectQaDatabase();
  });

  beforeEach(async () => {
    await resetQaDatabase();
  });

  afterAll(async () => {
    await teardownQaDatabase();
  });

  test('REG-01: GET /api/boards/search is not misrouted to GET /api/boards/:id ObjectId validation', async () => {
    const { agent } = await registerQaUser('Search Reg', 'searchreg@qa.test');
    const res = await agent.get('/api/boards/search?q=CRM');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.boards)).toBe(true);
    expect(Array.isArray(res.body.cards)).toBe(true);
  });

  test('REG-02: /api/users/me/sessions/revoke-others retains current sid session even without /api/auth refresh cookie', async () => {
    const { cookies } = await registerQaUser('Session Reg', 'sessreg@qa.test');
    const accessCookie = cookies.find((c) => c.startsWith('tb_access_token='));
    expect(accessCookie).toBeTruthy();

    // Second login creates session 2
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'sessreg@qa.test', password: 'Password123!' });

    // Call /users/me/sessions/revoke-others using ONLY access cookie (browser path=/ behavior)
    const revokeRes = await request(app)
      .post('/api/users/me/sessions/revoke-others')
      .set('Cookie', [accessCookie]);
    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.activeSessionCount).toBe(1);
  });

  test('REG-03: Shared cross-workspace board returns workspace + owner metadata and sends board_invite notification', async () => {
    const { agent: ownerAgent } = await registerQaUser('CRM Host', 'crmhost@qa.test');
    const { agent: guestAgent, user: guest } = await registerQaUser('CRM Guest', 'crmguest@qa.test');

    await ownerAgent.get('/api/workspaces');
    await guestAgent.get('/api/workspaces');

    const board = (await ownerAgent.post('/api/boards').send({ title: 'Cross-WS Regression Board' })).body.board;
    await ownerAgent.post(`/api/boards/${board._id}/members`).send({ email: guest.email, role: 'member' });

    const guestBoards = (await guestAgent.get('/api/boards')).body.boards;
    const found = guestBoards.find((b) => b._id === board._id);
    expect(found).toBeTruthy();
    expect(found.workspace.name).toBe('TaskBoard Workspace');
    expect(found.owner.name).toBe('CRM Host');

    const guestNotifs = (await guestAgent.get('/api/notifications')).body.notifications;
    expect(guestNotifs.some((n) => n.type === 'board_invite')).toBe(true);
  });
});
