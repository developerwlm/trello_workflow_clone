import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard_phase3_test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_characters_minimum_key';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_characters_minimum_key';
process.env.CLIENT_URL = 'http://localhost:5173';

const { default: createApp } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { default: Board } = await import('../src/models/Board.js');
const { default: Card } = await import('../src/models/Card.js');
const { default: List } = await import('../src/models/List.js');
const { default: User } = await import('../src/models/User.js');
const { isValidHttpUrl } = await import('../src/utils/urlValidator.js');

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

describe('Phase 3: Cards, Reordering & Validation Tests', () => {
  before(async () => {
    await connectDB(process.env.MONGO_URI);
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
    await Promise.all([
      User.syncIndexes(),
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

  it('validates safe HTTP/HTTPS URLs cleanly', () => {
    assert.equal(isValidHttpUrl('https://trello.com/b/123'), true);
    assert.equal(isValidHttpUrl('http://localhost:5173'), true);
    assert.equal(isValidHttpUrl('javascript:alert(1)'), false);
    assert.equal(isValidHttpUrl('data:text/html,<script>'), false);
    assert.equal(isValidHttpUrl('not a url'), false);
  });

  it('creates minimal, long-title, and special-character cards with 1000-step spacing', async () => {
    const { agent: ownerAgent } = await registerAgent('Owner', 'owner@example.com');
    const { agent: outsiderAgent } = await registerAgent('Outsider', 'outsider@example.com');

    const boardRes = await ownerAgent.post('/api/boards').send({ title: 'CRM Board' });
    const boardId = boardRes.body.board._id;

    const listRes = await ownerAgent.post('/api/lists').send({ boardId, title: 'To Do' });
    const listId = listRes.body.list._id;

    const longTitle = 'A'.repeat(240);
    const specialTitle = `!@#$%^&*()_+-=[]{}|;':",.<>?/~`;

    const c1 = await ownerAgent.post('/api/cards').send({ listId, title: 'Minimal Card' });
    const c2 = await ownerAgent.post('/api/cards').send({ listId, title: longTitle });
    const c3 = await ownerAgent.post('/api/cards').send({ listId, title: specialTitle });

    assert.equal(c1.status, 201);
    assert.equal(c1.body.card.position, 1000);
    assert.equal(c2.status, 201);
    assert.equal(c2.body.card.title, longTitle);
    assert.equal(c2.body.card.position, 2000);
    assert.equal(c3.status, 201);
    assert.equal(c3.body.card.title, specialTitle);
    assert.equal(c3.body.card.position, 3000);

    // Non-member blocked
    const outsiderCreate = await outsiderAgent
      .post('/api/cards')
      .send({ listId, title: 'Unauthorized' });
    assert.equal(outsiderCreate.status, 403);
  });

  it('moves cards intra-list and cross-list with midpoint position, rebalance, and activity logging', async () => {
    const { agent: ownerAgent } = await registerAgent('Owner', 'owner@example.com');
    const { user: outsider } = await registerAgent('Outsider', 'outsider@example.com');

    const b1 = await ownerAgent.post('/api/boards').send({ title: 'Main Board' });
    const b2 = await ownerAgent.post('/api/boards').send({ title: 'Other Board' });
    const boardId = b1.body.board._id;

    const todoRes = await ownerAgent.post('/api/lists').send({ boardId, title: 'To Do' });
    const doingRes = await ownerAgent.post('/api/lists').send({ boardId, title: 'In Progress' });
    const otherBoardList = await ownerAgent
      .post('/api/lists')
      .send({ boardId: b2.body.board._id, title: 'Foreign' });

    const todoId = todoRes.body.list._id;
    const doingId = doingRes.body.list._id;

    const c1 = await ownerAgent.post('/api/cards').send({ listId: todoId, title: 'Card 1' });
    const c2 = await ownerAgent.post('/api/cards').send({ listId: todoId, title: 'Card 2' });
    const c3 = await ownerAgent.post('/api/cards').send({ listId: todoId, title: 'Card 3' });

    // Intra-list move: move Card 3 to index 1 (between 1000 and 2000 -> 1500)
    const intraMove = await ownerAgent
      .patch(`/api/cards/${c3.body.card._id}/move`)
      .send({ targetListId: todoId, targetIndex: 1 });
    assert.equal(intraMove.status, 200);
    assert.equal(intraMove.body.card.position, 1500);
    assert.deepEqual(
      intraMove.body.listCards.map((c) => c.title),
      ['Card 1', 'Card 3', 'Card 2']
    );

    // Cross-list move: Card 3 -> In Progress
    const crossMove = await ownerAgent
      .patch(`/api/cards/${c3.body.card._id}/move`)
      .send({ targetListId: doingId, targetIndex: 0 });
    assert.equal(crossMove.status, 200);
    assert.equal(crossMove.body.card.list, doingId);

    // Cross-board move rejected
    const foreignMove = await ownerAgent
      .patch(`/api/cards/${c1.body.card._id}/move`)
      .send({ targetListId: otherBoardList.body.list._id, targetIndex: 0 });
    assert.equal(foreignMove.status, 400);

    // Assigning non-board-member rejected
    const badAssign = await ownerAgent
      .patch(`/api/cards/${c1.body.card._id}`)
      .send({ members: [outsider._id] });
    assert.equal(badAssign.status, 400);

    // Invalid due date rejected
    const badDue = await ownerAgent
      .patch(`/api/cards/${c1.body.card._id}`)
      .send({ dueDate: '99/99/9999' });
    assert.equal(badDue.status, 400);

    // Rebalance when gap < 0.001
    await Card.updateOne({ _id: c1.body.card._id }, { $set: { position: 1000 } });
    await Card.updateOne({ _id: c2.body.card._id }, { $set: { position: 1000.0005 } });
    const moveBack = await ownerAgent
      .patch(`/api/cards/${c3.body.card._id}/move`)
      .send({ targetListId: todoId, targetIndex: 1 });
    assert.equal(moveBack.status, 200);
    assert.equal(moveBack.body.rebalanced, true);
    assert.deepEqual(
      moveBack.body.listCards.map((c) => c.position),
      [1000, 2000, 3000]
    );

    // Verify activity entry for cross-list move
    const actRes = await ownerAgent.get(`/api/boards/${boardId}/activities`);
    const moveActivity = actRes.body.activities.find((a) => a.type === 'card.moved');
    assert.ok(moveActivity);
    assert.match(moveActivity.message, /moved this card from/i);
  });
});
