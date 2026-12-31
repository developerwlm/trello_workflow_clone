import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard_phase4_test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_characters_minimum_key';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_characters_minimum_key';
process.env.CLIENT_URL = 'http://localhost:5173';

const { default: createApp } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { default: Board } = await import('../src/models/Board.js');
const { default: Card } = await import('../src/models/Card.js');
const { default: Comment } = await import('../src/models/Comment.js');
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

describe('Phase 4: Card Modal Details, Checklists, Attachments & Comments Tests', () => {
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
      Comment.syncIndexes(),
    ]);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDB();
  });

  it('manages checklist progress, attachments URL validation, and board labels', async () => {
    const { agent: ownerAgent } = await registerAgent('Owner', 'owner@example.com');
    const boardRes = await ownerAgent.post('/api/boards').send({ title: 'QA Board' });
    const boardId = boardRes.body.board._id;
    const listRes = await ownerAgent.post('/api/lists').send({ boardId, title: 'To Do' });
    const cardRes = await ownerAgent
      .post('/api/cards')
      .send({ listId: listRes.body.list._id, title: 'Detail Test Card' });
    const cardId = cardRes.body.card._id;

    // Create checklist + 3 items
    await ownerAgent
      .post(`/api/cards/${cardId}/checklist`)
      .send({ title: 'QA Verification Checklist' });
    const i1 = await ownerAgent
      .post(`/api/cards/${cardId}/checklist/items`)
      .send({ text: 'Item 1' });
    const i2 = await ownerAgent
      .post(`/api/cards/${cardId}/checklist/items`)
      .send({ text: 'Item 2' });
    const i3 = await ownerAgent
      .post(`/api/cards/${cardId}/checklist/items`)
      .send({ text: 'Item 3' });

    const items = i3.body.card.checklist.items;
    assert.equal(items.length, 3);

    // Complete all 3 items -> logs checklist.completed
    await ownerAgent
      .patch(`/api/cards/${cardId}/checklist/items/${items[0]._id}`)
      .send({ completed: true });
    await ownerAgent
      .patch(`/api/cards/${cardId}/checklist/items/${items[1]._id}`)
      .send({ completed: true });
    const allDone = await ownerAgent
      .patch(`/api/cards/${cardId}/checklist/items/${items[2]._id}`)
      .send({ completed: true });
    assert.equal(
      allDone.body.card.checklist.items.filter((i) => i.completed).length,
      3
    );

    // Reopen 1 item -> 2/3
    const reopen = await ownerAgent
      .patch(`/api/cards/${cardId}/checklist/items/${items[2]._id}`)
      .send({ completed: false });
    assert.equal(
      reopen.body.card.checklist.items.filter((i) => i.completed).length,
      2
    );

    // Attachments: reject unsafe URL, accept https URL, delete attachment
    const badAttach = await ownerAgent
      .post(`/api/cards/${cardId}/attachments`)
      .send({ url: 'javascript:alert(1)', title: 'Bad' });
    assert.equal(badAttach.status, 400);

    const goodAttach = await ownerAgent
      .post(`/api/cards/${cardId}/attachments`)
      .send({ url: 'https://trello.com/', title: 'Ref Link' });
    assert.equal(goodAttach.status, 201);
    assert.equal(goodAttach.body.card.attachments.length, 1);
    const attachmentId = goodAttach.body.card.attachments[0]._id;

    const delAttach = await ownerAgent.delete(
      `/api/cards/${cardId}/attachments/${attachmentId}`
    );
    assert.equal(delAttach.status, 200);
    assert.equal(delAttach.body.card.attachments.length, 0);

    // Board custom label sync
    await ownerAgent
      .patch(`/api/cards/${cardId}`)
      .send({ labels: [{ color: 'green', name: '' }] });
    const renameLabel = await ownerAgent
      .patch(`/api/boards/${boardId}/labels`)
      .send({ color: 'green', name: 'Ready' });
    assert.equal(renameLabel.status, 200);

    const detailRes = await ownerAgent.get(`/api/cards/${cardId}`);
    assert.equal(detailRes.body.card.labels[0].name, 'Ready');
    assert.ok(detailRes.body.activities.some((a) => a.type === 'checklist.completed'));
  });

  it('enforces comment creation, author-only edits, and owner/author deletes', async () => {
    const { agent: ownerAgent } = await registerAgent('Owner', 'owner@example.com');
    const { agent: m1Agent, user: m1 } = await registerAgent('Member 1', 'm1@example.com');
    const { agent: m2Agent, user: m2 } = await registerAgent('Member 2', 'm2@example.com');
    const { agent: outsiderAgent } = await registerAgent('Outsider', 'out@example.com');

    const boardRes = await ownerAgent.post('/api/boards').send({ title: 'Comments Board' });
    const boardId = boardRes.body.board._id;
    await ownerAgent.post(`/api/boards/${boardId}/members`).send({ email: m1.email });
    await ownerAgent.post(`/api/boards/${boardId}/members`).send({ email: m2.email });

    const listRes = await ownerAgent.post('/api/lists').send({ boardId, title: 'To Do' });
    const cardRes = await ownerAgent
      .post('/api/cards')
      .send({ listId: listRes.body.list._id, title: 'Discuss Feature' });
    const cardId = cardRes.body.card._id;

    // Member 1 posts comment
    const createRes = await m1Agent
      .post(`/api/cards/${cardId}/comments`)
      .send({ text: 'Initial review comment' });
    assert.equal(createRes.status, 201);
    const commentId = createRes.body.comment._id;

    // Outsider cannot read card details or comments
    const outsiderGet = await outsiderAgent.get(`/api/cards/${cardId}`);
    assert.equal(outsiderGet.status, 403);

    // Member 2 and Owner cannot edit Member 1's comment
    const m2Edit = await m2Agent
      .patch(`/api/comments/${commentId}`)
      .send({ text: 'Hijacked' });
    assert.equal(m2Edit.status, 403);

    const ownerEdit = await ownerAgent
      .patch(`/api/comments/${commentId}`)
      .send({ text: 'Owner edit' });
    assert.equal(ownerEdit.status, 403);

    // Author can edit
    const m1Edit = await m1Agent
      .patch(`/api/comments/${commentId}`)
      .send({ text: 'Updated review comment' });
    assert.equal(m1Edit.status, 200);
    assert.equal(m1Edit.body.comment.text, 'Updated review comment');

    // Member 2 cannot delete Member 1's comment
    const m2Delete = await m2Agent.delete(`/api/comments/${commentId}`);
    assert.equal(m2Delete.status, 403);

    // Board Owner can delete
    const ownerDelete = await ownerAgent.delete(`/api/comments/${commentId}`);
    assert.equal(ownerDelete.status, 200);

    const detailsAfterDelete = await m1Agent.get(`/api/cards/${cardId}`);
    assert.equal(detailsAfterDelete.body.comments.length, 0);
  });
});
