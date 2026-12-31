import path from 'path';
import { fileURLToPath } from 'url';
import request from 'supertest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure strictly isolated QA test DB and deterministic test env BEFORE loading app
process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard_qa_test';
process.env.JWT_ACCESS_SECRET = 'qa_test_access_secret_32_chars_minimum_key';
process.env.JWT_REFRESH_SECRET = 'qa_test_refresh_secret_32_chars_minimum_key';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.GOOGLE_CLIENT_ID = '';
process.env.GOOGLE_CLIENT_SECRET = '';

// Use exact same Mongoose instance bound by server models
const { default: mongoose } = await import('../../../server/node_modules/mongoose/index.js');
const { default: createApp } = await import('../../../server/src/app.js');
const { connectDB, disconnectDB } = await import('../../../server/src/config/db.js');

const { default: Activity } = await import('../../../server/src/models/Activity.js');
const { default: AutomationLog } = await import('../../../server/src/models/AutomationLog.js');
const { default: AutomationRule } = await import('../../../server/src/models/AutomationRule.js');
const { default: Board } = await import('../../../server/src/models/Board.js');
const { default: Card } = await import('../../../server/src/models/Card.js');
const { default: Comment } = await import('../../../server/src/models/Comment.js');
const { default: List } = await import('../../../server/src/models/List.js');
const { default: Notification } = await import('../../../server/src/models/Notification.js');
const { default: User } = await import('../../../server/src/models/User.js');
const { default: Workspace } = await import('../../../server/src/models/Workspace.js');

export const app = createApp();

export const Models = {
  Activity,
  AutomationLog,
  AutomationRule,
  Board,
  Card,
  Comment,
  List,
  Notification,
  User,
  Workspace,
};

export async function connectQaDatabase() {
  if (!process.env.MONGO_URI.includes('qa_test')) {
    throw new Error('Safety block: QA tests must target isolated taskboard_qa_test database');
  }
  await connectDB(process.env.MONGO_URI);
}

export async function resetQaDatabase() {
  if (mongoose.connection.readyState !== 1) return;
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(Models).map((M) => M.syncIndexes()));
}

export async function teardownQaDatabase() {
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.db.dropDatabase();
  }
  await disconnectDB();
}

export async function registerQaUser(name, email, password = 'Password123!') {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({ name, email, password });
  return { agent, res, user: res.body.user, cookies: res.headers['set-cookie'] || [] };
}

export { mongoose, request };
