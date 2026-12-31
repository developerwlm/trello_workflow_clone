import mongoose from 'mongoose';
import createApp from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import env, { validateEnv } from './config/env.js';
import { verifyEmailTransport } from './utils/email.js';

let reconnectTimer = null;
let isShuttingDown = false;

async function connectWithRetry() {
  if (isShuttingDown || mongoose.connection.readyState === 1) {
    return;
  }
  try {
    await connectDB(env.mongoUri);
    console.info('[TaskBoard] Connected to MongoDB');
  } catch (err) {
    console.error(
      `[TaskBoard DB] Connection failed (${err?.message || err}). Retrying in 10s...`
    );
    if (!isShuttingDown && !reconnectTimer) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectWithRetry();
      }, 10000);
    }
  }
}

async function startServer() {
  validateEnv();

  const app = createApp();
  const explicitHost = (process.env.HOST || '').trim();
  const listenArgs =
    typeof env.port === 'number' && explicitHost ? [env.port, explicitHost] : [env.port];

  const onListening = () => {
    const targetLabel =
      typeof env.port === 'number'
        ? `http://${explicitHost || '0.0.0.0'}:${env.port}`
        : String(env.port);
    console.info(`[TaskBoard] Server listening on ${targetLabel} (${env.nodeEnv})`);

    verifyEmailTransport().catch((err) => {
      console.error('[TaskBoard Email] Startup verification error:', err?.message || err);
    });
  };

  const server = app.listen(...listenArgs, onListening);

  await connectWithRetry();

  const shutdown = async (signal) => {
    isShuttingDown = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    console.info(`[TaskBoard] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('[TaskBoard] Failed to start server:', err);
  process.exit(1);
});
