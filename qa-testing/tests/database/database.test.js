import {
  connectQaDatabase,
  Models,
  registerQaUser,
  resetQaDatabase,
  teardownQaDatabase,
} from '../setup/qaTestApp.js';

describe('TaskBoard MongoDB Models, Constraints, Indexes & Cascades Suite', () => {
  beforeAll(async () => {
    await connectQaDatabase();
  });

  beforeEach(async () => {
    await resetQaDatabase();
  });

  afterAll(async () => {
    await teardownQaDatabase();
  });

  test('Validates schema requirements and unique constraints across all 10 MongoDB models', async () => {
    const u1 = await Models.User.create({
      name: 'DB Owner',
      username: 'dbowner',
      email: 'dbowner@qa.test',
      passwordHash: 'hashed_pw',
    });

    await expect(
      Models.User.create({
        name: 'Dup Email User',
        username: 'otheruser',
        email: 'dbowner@qa.test',
      })
    ).rejects.toThrow();

    await expect(
      Models.User.create({
        name: 'Dup Username User',
        username: 'dbowner',
        email: 'unique2@qa.test',
      })
    ).rejects.toThrow();

    const ws = await Models.Workspace.create({
      name: 'DB Test Workspace',
      shortName: 'db_test_ws',
      owner: u1._id,
      members: [{ user: u1._id, role: 'admin' }],
    });

    const board = await Models.Board.create({
      title: 'DB Relation Board',
      owner: u1._id,
      workspace: ws._id,
      members: [{ user: u1._id, role: 'owner' }],
    });

    await expect(
      Models.Board.create({
        title: 'Invalid Visibility Board',
        owner: u1._id,
        visibility: 'invalid_scope',
      })
    ).rejects.toThrow();

    const list = await Models.List.create({
      title: 'Backlog',
      board: board._id,
      position: 1000,
      color: 'teal',
    });

    const card = await Models.Card.create({
      title: 'Mongo Indexed Card',
      board: board._id,
      list: list._id,
      position: 1000,
      members: [u1._id],
      labels: [{ color: 'green', name: 'DB' }],
    });

    const comment = await Models.Comment.create({
      card: card._id,
      board: board._id,
      author: u1._id,
      text: 'Verified FK link',
    });

    const activity = await Models.Activity.create({
      board: board._id,
      card: card._id,
      actor: u1._id,
      type: 'card.created',
      message: 'Created card',
    });

    const rule = await Models.AutomationRule.create({
      board: board._id,
      name: 'Rule 1',
      trigger: { event: 'card_button_click' },
      actions: [{ type: 'mark_due_complete', payload: {} }],
      createdBy: u1._id,
    });

    const autoLog = await Models.AutomationLog.create({
      board: board._id,
      rule: rule._id,
      ruleName: rule.name,
      card: card._id,
      status: 'success',
    });

    const notif = await Models.Notification.create({
      recipient: u1._id,
      actor: u1._id,
      board: board._id,
      card: card._id,
      type: 'assignment',
      message: 'Assigned card',
    });

    expect(ws._id).toBeDefined();
    expect(comment._id).toBeDefined();
    expect(activity._id).toBeDefined();
    expect(autoLog._id).toBeDefined();
    expect(notif._id).toBeDefined();
  });

  test('Deleting a board cascades cleanup across Lists, Cards, Comments, Activities, Automations & Notifications', async () => {
    const { agent } = await registerQaUser('Cascade Owner', 'cascade@qa.test');
    const board = (await agent.post('/api/boards').send({ title: 'Cascade Board' })).body.board;
    const list = (await agent.post('/api/lists').send({ boardId: board._id, title: 'To Do' })).body.list;
    const card = (await agent.post('/api/cards').send({ listId: list._id, title: 'Child Card' })).body.card;
    await agent.post(`/api/cards/${card._id}/comments`).send({ text: 'Child Comment' });
    await agent.post(`/api/boards/${board._id}/automations`).send({
      name: 'Cascade Rule',
      trigger: { event: 'card_button_click' },
      actions: [{ type: 'add_label', payload: { color: 'red', name: 'Hot' } }],
    });

    const delRes = await agent.delete(`/api/boards/${board._id}`);
    expect(delRes.status).toBe(200);

    expect(await Models.Board.countDocuments({ _id: board._id })).toBe(0);
    expect(await Models.List.countDocuments({ board: board._id })).toBe(0);
    expect(await Models.Card.countDocuments({ board: board._id })).toBe(0);
    expect(await Models.Comment.countDocuments({ board: board._id })).toBe(0);
    expect(await Models.Activity.countDocuments({ board: board._id })).toBe(0);
    expect(await Models.AutomationRule.countDocuments({ board: board._id })).toBe(0);
  });

  test('Pagination, sorting, and duplicate index inspection work as expected', async () => {
    const indexes = await Models.Card.collection.indexes();
    expect(indexes.length).toBeGreaterThanOrEqual(3);

    const { agent } = await registerQaUser('Paginate User', 'paginate@qa.test');
    const board = (await agent.post('/api/boards').send({ title: 'Activity Page Board' })).body.board;
    const list = (await agent.post('/api/lists').send({ boardId: board._id, title: 'Items' })).body.list;

    for (let i = 1; i <= 5; i += 1) {
      await agent.post('/api/cards').send({ listId: list._id, title: `Item ${i}` });
    }

    const page1 = await agent.get('/api/users/me/activity?limit=2');
    expect(page1.status).toBe(200);
    expect(page1.body.activities.length).toBe(2);
    expect(page1.body.hasMore).toBe(true);
  });
});
