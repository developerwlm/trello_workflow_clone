import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard_profile_test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_characters_minimum_key';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_characters_minimum_key';
process.env.CLIENT_URL = 'http://localhost:5173';

const { default: createApp } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { default: AutomationRule } = await import('../src/models/AutomationRule.js');
const { default: Board } = await import('../src/models/Board.js');
const { default: Card } = await import('../src/models/Card.js');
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

describe('User Profile, Activity, Cards, Settings, Export & Applications Tests', () => {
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
      AutomationRule.syncIndexes(),
    ]);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDB();
  });

  it('auto-generates unique usernames, updates profile & preferences, and rejects duplicate usernames', async () => {
    const { agent: a1, user: u1 } = await registerAgent('Mathesh M', 'mathesh@example.com');
    const { agent: a2, user: u2 } = await registerAgent('Mathesh Two', 'mathesh@other.com');

    assert.ok(u1.username);
    assert.ok(u2.username);
    assert.notEqual(u1.username, u2.username);

    // Update profile
    const updateRes = await a1.patch('/api/users/me/profile').send({
      name: 'Mathesh Updated',
      username: 'matheshm4',
      bio: 'Building TaskBoard workflows.',
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.user.username, 'matheshm4');
    assert.equal(updateRes.body.user.bio, 'Building TaskBoard workflows.');

    // Duplicate username rejected with 409
    const dupRes = await a2.patch('/api/users/me/profile').send({
      username: 'matheshm4',
    });
    assert.equal(dupRes.status, 409);

    // Update preferences
    const prefRes = await a1.patch('/api/users/me/preferences').send({
      emailFrequency: 'instantly',
      colorblindMode: true,
      keyboardShortcutsEnabled: false,
      labsEnabled: true,
      customWidgetCards: true,
      emailTypes: { comments: false },
    });
    assert.equal(prefRes.status, 200);
    assert.equal(prefRes.body.user.preferences.emailFrequency, 'instantly');
    assert.equal(prefRes.body.user.preferences.colorblindMode, true);
    assert.equal(prefRes.body.user.preferences.keyboardShortcutsEnabled, false);
    assert.equal(prefRes.body.user.preferences.labsEnabled, true);
    assert.equal(prefRes.body.user.preferences.emailTypes.comments, false);
  });

  it('returns paginated user activity, assigned cards, sessions, export JSON, and applications', async () => {
    const { agent, user } = await registerAgent('Mathesh M', 'mathesh@example.com');

    // Second login creates a second active session
    const secondAgent = request.agent(app);
    await secondAgent.post('/api/auth/login').send({
      email: 'mathesh@example.com',
      password: 'Password123!',
    });

    const boardRes = await agent.post('/api/boards').send({ title: 'Profile Board' });
    const boardId = boardRes.body.board._id;
    const listRes = await agent.post('/api/lists').send({ boardId, title: 'To Do' });
    const c1 = await agent.post('/api/cards').send({
      listId: listRes.body.list._id,
      title: 'Assigned Card 1',
    });
    await agent.post('/api/cards').send({
      listId: listRes.body.list._id,
      title: 'Unassigned Card 2',
    });

    await agent.patch(`/api/cards/${c1.body.card._id}`).send({
      members: [user._id],
      dueDate: new Date(Date.now() + 86400000).toISOString(),
    });

    await agent.post(`/api/boards/${boardId}/automations`).send({
      name: 'Butler Style Rule',
      enabled: true,
      trigger: { event: 'card_created_in_list', listName: 'To Do' },
      actions: [{ type: 'add_label', payload: { color: 'blue', name: 'Auto' } }],
    });

    // Activity pagination
    const actPage1 = await agent.get('/api/users/me/activity?limit=2');
    assert.equal(actPage1.status, 200);
    assert.equal(actPage1.body.activities.length, 2);
    assert.equal(actPage1.body.hasMore, true);

    const lastTime = actPage1.body.activities[1].createdAt;
    const actPage2 = await agent.get(
      `/api/users/me/activity?limit=10&before=${encodeURIComponent(lastTime)}`
    );
    assert.equal(actPage2.status, 200);
    assert.ok(actPage2.body.activities.length >= 1);

    // Assigned cards
    const cardsRes = await agent.get('/api/users/me/cards');
    assert.equal(cardsRes.status, 200);
    assert.equal(cardsRes.body.cards.length, 1);
    assert.equal(cardsRes.body.cards[0].title, 'Assigned Card 1');

    // Sessions & revoke-others
    const sessionsBefore = await agent.get('/api/users/me/sessions');
    assert.equal(sessionsBefore.body.activeSessionCount, 2);

    const revokeRes = await agent.post('/api/users/me/sessions/revoke-others');
    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.body.activeSessionCount, 1);

    // Personal export JSON
    const exportRes = await agent.get('/api/users/me/export');
    assert.equal(exportRes.status, 200);
    const parsedExport = JSON.parse(exportRes.text);
    assert.equal(parsedExport.account.email, 'mathesh@example.com');
    assert.equal(parsedExport.assignedCards.length, 1);

    // Applications & revoke rule
    const appsRes = await agent.get('/api/users/me/applications');
    assert.equal(appsRes.status, 200);
    assert.equal(appsRes.body.rules.length, 1);
    const ruleId = appsRes.body.rules[0]._id;

    const revokeRuleRes = await agent.patch(`/api/users/me/applications/${ruleId}/revoke`);
    assert.equal(revokeRuleRes.status, 200);
    assert.equal(revokeRuleRes.body.rule.enabled, false);
  });
});
