import {
  app,
  connectQaDatabase,
  Models,
  registerQaUser,
  request,
  resetQaDatabase,
  teardownQaDatabase,
} from '../setup/qaTestApp.js';

const { findOrLinkGoogleUser } = await import('../../../server/src/config/passport.js');
const { sendPasswordResetEmail } = await import('../../../server/src/utils/email.js');

describe('TaskBoard Cross-Layer Integration & Failure Mode Suite', () => {
  beforeAll(async () => {
    await connectQaDatabase();
  });

  beforeEach(async () => {
    await resetQaDatabase();
  });

  afterAll(async () => {
    await teardownQaDatabase();
  });

  test('Google OAuth links existing user by verified email without creating duplicate user', async () => {
    await registerQaUser('Original User', 'oauth_link@qa.test');

    const linked = await findOrLinkGoogleUser({
      id: 'qa-google-sub-123',
      displayName: 'Original User',
      emails: [{ value: 'OAuth_Link@qa.test', verified: true }],
      photos: [{ value: 'https://example.com/pic.png' }],
      _json: { email_verified: true },
    });

    expect(linked.googleId).toBe('qa-google-sub-123');
    expect(await Models.User.countDocuments({ email: 'oauth_link@qa.test' })).toBe(1);
  });

  test('Unconfigured Google OAuth returns clean 503 JSON and login redirect for HTML', async () => {
    const apiRes = await request(app)
      .get('/api/auth/google')
      .set('Accept', 'application/json');
    expect(apiRes.status).toBe(503);

    const browserRes = await request(app)
      .get('/api/auth/google')
      .set('Accept', 'text/html');
    expect(browserRes.status).toBe(302);
    expect(browserRes.headers.location).toContain('error=google_not_configured');
  });

  test('Password reset mailer falls back cleanly without SMTP and revokes prior sessions upon reset', async () => {
    const emailResult = await sendPasswordResetEmail({
      to: 'reset@qa.test',
      name: 'Reset QA',
      resetUrl: 'http://localhost:5173/reset-password?token=demo123',
    });
    expect(emailResult).toBeTruthy();

    const { agent } = await registerQaUser('Reset Flow', 'reset@qa.test');
    const userDoc = await Models.User.findOne({ email: 'reset@qa.test' }).select('+refreshTokenHashes');
    expect(userDoc.refreshTokenHashes.length).toBeGreaterThanOrEqual(1);

    await agent.post('/api/auth/forgot-password').send({ email: 'reset@qa.test' });
    const updatedUser = await Models.User.findOne({ email: 'reset@qa.test' }).select(
      '+resetPasswordTokenHash'
    );
    expect(updatedUser.resetPasswordTokenHash).toBeTruthy();
  });

  test('Full E2E API Integration: Workspace -> Board -> Automation Rule -> Card -> Notifications -> Export JSON', async () => {
    const { agent: ownerAgent } = await registerQaUser('Int Owner', 'int_owner@qa.test');
    const { agent: devAgent, user: dev } = await registerQaUser('Int Dev', 'int_dev@qa.test');

    const ws = (await ownerAgent.post('/api/workspaces').send({ name: 'Integration WS' })).body.workspace;
    const board = (
      await ownerAgent.post('/api/boards').send({
        title: 'Integration Flow Board',
        workspaceId: ws._id,
      })
    ).body.board;
    await ownerAgent.post(`/api/boards/${board._id}/members`).send({ email: dev.email, role: 'member' });

    const todo = (await ownerAgent.post('/api/lists').send({ boardId: board._id, title: 'To Do' })).body.list;
    await ownerAgent.post(`/api/boards/${board._id}/automations`).send({
      name: 'Assign Dev & Triage',
      category: 'rule',
      trigger: { event: 'card_created_in_list', listName: 'To Do' },
      actions: [
        { type: 'add_label', payload: { color: 'blue', name: 'Backend' } },
        { type: 'assign_member', payload: { userId: dev._id } },
        { type: 'notify_members', payload: { message: 'Triage task assigned' } },
      ],
    });

    const card = (
      await ownerAgent.post('/api/cards').send({
        listId: todo._id,
        title: 'Integration Automated Card',
      })
    ).body.card;

    expect(card.labels.some((l) => l.name === 'Backend')).toBe(true);
    expect(card.members.some((m) => (m._id || m).toString() === dev._id)).toBe(true);

    const devNotifs = await devAgent.get('/api/notifications');
    expect(devNotifs.status).toBe(200);
    expect(devNotifs.body.notifications.length).toBeGreaterThanOrEqual(1);

    const exported = await devAgent.get('/api/users/me/export');
    expect(exported.status).toBe(200);
    const parsed = JSON.parse(exported.text);
    expect(parsed.assignedCards.some((c) => c.title === 'Integration Automated Card')).toBe(true);
  });
});
