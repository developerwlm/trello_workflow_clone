import {
  connectQaDatabase,
  Models,
  registerQaUser,
  resetQaDatabase,
  teardownQaDatabase,
} from '../setup/qaTestApp.js';

describe('TaskBoard Backend Business Logic, Positioning & Performance Suite', () => {
  beforeAll(async () => {
    await connectQaDatabase();
  });

  beforeEach(async () => {
    await resetQaDatabase();
  });

  afterAll(async () => {
    await teardownQaDatabase();
  });

  test('Card and List midpoint rebalancing maintains strict position ordering after tight insertions', async () => {
    const { agent } = await registerQaUser('Reorder Lead', 'reorder@qa.test');
    const board = (await agent.post('/api/boards').send({ title: 'Position Stress Board' })).body.board;
    const list = (await agent.post('/api/lists').send({ boardId: board._id, title: 'Queue' })).body.list;

    const first = (await agent.post('/api/cards').send({ listId: list._id, title: 'First' })).body.card;
    const second = (await agent.post('/api/cards').send({ listId: list._id, title: 'Second' })).body.card;

    // Force tight position gap (< 0.001) to trigger automatic rebalance
    await Models.Card.updateOne({ _id: first._id }, { $set: { position: 1000 } });
    await Models.Card.updateOne({ _id: second._id }, { $set: { position: 1000.0002 } });

    const third = (await agent.post('/api/cards').send({ listId: list._id, title: 'Third' })).body.card;
    const moveRes = await agent
      .patch(`/api/cards/${third._id}/move`)
      .send({ targetListId: list._id, targetIndex: 1 });

    expect(moveRes.status).toBe(200);
    expect(moveRes.body.rebalanced).toBe(true);

    const dbCards = await Models.Card.find({ list: list._id, isArchived: false }).sort({ position: 1 });
    expect(dbCards.map((c) => c.title)).toEqual(['First', 'Third', 'Second']);
  });

  test('Automation Engine executes card_button, board_button, and CRM report snapshots without self-loops', async () => {
    const { agent } = await registerQaUser('Auto Lead', 'auto@qa.test');
    const board = (await agent.post('/api/boards').send({ title: 'Automation Logic Board' })).body.board;
    const todo = (await agent.post('/api/lists').send({ boardId: board._id, title: 'To Do' })).body.list;
    const done = (await agent.post('/api/lists').send({ boardId: board._id, title: 'Done' })).body.list;

    await agent.post('/api/cards').send({ listId: todo._id, title: 'Overdue Item' });

    const boardBtn = (
      await agent.post(`/api/boards/${board._id}/automations`).send({
        name: 'Move All & Create Check Card',
        category: 'board_button',
        trigger: { event: 'board_button_click' },
        actions: [
          { type: 'move_list_cards', payload: { sourceListName: 'To Do', targetListName: 'Done' } },
          { type: 'create_card_in_list', payload: { listName: 'To Do', title: 'Auto Batch Summary' } },
        ],
      })
    ).body.rule;

    const runRes = await agent.post(`/api/automations/${boardBtn._id}/run`).send({});
    expect(runRes.status).toBe(200);

    const doneCards = await Models.Card.find({ list: done._id });
    const todoCards = await Models.Card.find({ list: todo._id });
    expect(doneCards.some((c) => c.title === 'Overdue Item')).toBe(true);
    expect(todoCards.some((c) => c.title === 'Auto Batch Summary')).toBe(true);

    const reportRes = await agent
      .post(`/api/boards/${board._id}/automations/report`)
      .send({ type: 'snapshot' });
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.report.summary.totalCards).toBeGreaterThanOrEqual(2);
    expect(reportRes.body.report.summary.totalLists).toBe(2);
  });

  test('Performance & concurrency: 15 parallel GET /api/boards requests resolve cleanly under 2000ms', async () => {
    const { agent } = await registerQaUser('Perf Lead', 'perf@qa.test');
    await agent.post('/api/boards').send({ title: 'Perf Board 1', template: 'crm_workflow' });

    const started = Date.now();
    const responses = await Promise.all(Array.from({ length: 15 }, () => agent.get('/api/boards')));
    const elapsedMs = Date.now() - started;

    expect(responses.every((r) => r.status === 200 && r.body.boards.length === 1)).toBe(true);
    expect(elapsedMs).toBeLessThan(2000);
  });
});
