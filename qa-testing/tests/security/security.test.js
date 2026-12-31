const { default: jwt } = await import('../../../server/node_modules/jsonwebtoken/index.js');
import {
  app,
  connectQaDatabase,
  Models,
  registerQaUser,
  request,
  resetQaDatabase,
  teardownQaDatabase,
} from '../setup/qaTestApp.js';

describe('TaskBoard Application Security, Injection, Auth & OWASP Checks Suite', () => {
  beforeAll(async () => {
    await connectQaDatabase();
  });

  beforeEach(async () => {
    await resetQaDatabase();
  });

  afterAll(async () => {
    await teardownQaDatabase();
  });

  test('Rejects forged, expired, tampered, and wrong-type JWT tokens cleanly (401)', async () => {
    const expired = jwt.sign(
      { sub: '65f000000000000000000001', email: 'a@b.c', type: 'access' },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: -10 }
    );
    const wrongSecret = jwt.sign(
      { sub: '65f000000000000000000001', email: 'a@b.c', type: 'access' },
      'wrong_secret_12345678901234567890'
    );
    const wrongType = jwt.sign(
      { sub: '65f000000000000000000001', type: 'refresh' },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '15m' }
    );

    for (const token of [expired, wrongSecret, wrongType, 'malformed.jwt.payload']) {
      const res = await request(app)
        .get('/api/auth/me')
        .set('Cookie', [`tb_access_token=${token}`]);
      expect(res.status).toBe(401);
    }
  });

  test('Blocks NoSQL operator injection payloads in login, register, search, and profile endpoints', async () => {
    await registerQaUser('Victim User', 'victim@qa.test');

    const sqliLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: { $ne: null }, password: { $gt: '' } });
    expect(sqliLogin.status).toBe(400);

    const { agent } = await registerQaUser('Prober', 'prober@qa.test');
    const injProfile = await agent
      .patch('/api/users/me/profile')
      .send({ username: { $gt: '' } });
    expect(injProfile.status).toBe(400);

    const regexDosSearch = await agent.get('/api/boards/search?q=(((.*)+)+)+$');
    expect(regexDosSearch.status).toBe(200);
  });

  test('Blocks unsafe XSS/JavaScript attachment URLs and invalid CSS gradient injections', async () => {
    const { agent } = await registerQaUser('Sec Board Owner', 'secboard@qa.test');

    const evilCssBoard = await agent.post('/api/boards').send({
      title: 'CSS Test',
      background: 'linear-gradient(red, url(javascript:alert(1)))',
    });
    expect(evilCssBoard.status).toBe(400);

    const board = (await agent.post('/api/boards').send({ title: 'Safe Board' })).body.board;
    const list = (await agent.post('/api/lists').send({ boardId: board._id, title: 'To Do' })).body.list;
    const card = (await agent.post('/api/cards').send({ listId: list._id, title: 'Attach Test' })).body.card;

    for (const dangerousUrl of [
      'javascript:alert(document.cookie)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///C:/Windows/System32/drivers/etc/hosts',
    ]) {
      const attRes = await agent
        .post(`/api/cards/${card._id}/attachments`)
        .send({ url: dangerousUrl });
      expect(attRes.status).toBe(400);
    }
  });

  test('Security headers, credential non-disclosure, CORS origin rejection, and IDOR checks', async () => {
    const { agent: a1 } = await registerQaUser('User One', 'u1sec@qa.test');
    const { agent: a2 } = await registerQaUser('User Two', 'u2sec@qa.test');

    const board1 = (await a1.post('/api/boards').send({ title: 'Private Secret Board' })).body.board;

    // IDOR attempt by user 2 against user 1's board
    const idorRead = await a2.get(`/api/boards/${board1._id}`);
    expect(idorRead.status).toBe(403);

    const meRes = await a1.get('/api/auth/me');
    expect(meRes.headers['x-content-type-options']).toBe('nosniff');
    expect(meRes.body.user.passwordHash).toBeUndefined();
    expect(meRes.body.user.refreshTokenHashes).toBeUndefined();

    // Verify raw DB model has hashed password (never plaintext)
    const dbUser = await Models.User.findOne({ email: 'u1sec@qa.test' }).select('+passwordHash');
    expect(dbUser.passwordHash.startsWith('$2')).toBe(true);

    // Untrusted Origin denied by CORS
    const badCors = await request(app)
      .get('/api/health')
      .set('Origin', 'https://untrusted-evil.example');
    expect(badCors.headers['access-control-allow-origin']).toBeUndefined();
  });
});
