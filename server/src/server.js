import mongoose from 'mongoose';
import createApp from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import env, { getEnvValidationErrors } from './config/env.js';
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
  const startupConfigErrors = env.isProd ? getEnvValidationErrors() : [];
  if (startupConfigErrors.length > 0) {
    console.error(
      `[TaskBoard] CONFIGURATION ERROR (fail-closed): ${startupConfigErrors.join(', ')}`
    );
  }

  const app = createApp({ startupConfigErrors });
  const explicitHost = (process.env.HOST || '').trim();
  // Only force loopback when explicitly requested for local-Nginx VPS;
  // omit host otherwise so Hostinger lsnode/Passenger hooks PORT cleanly.
  const bindLoopbackOnly = typeof env.port === 'number' && explicitHost === '127.0.0.1';
  const listenArgs = bindLoopbackOnly ? [env.port, explicitHost] : [env.port];

  const onListening = () => {
    const targetLabel =
      typeof env.port === 'number'
        ? bindLoopbackOnly
          ? `http://${explicitHost}:${env.port}`
          : `port ${env.port}`
        : String(env.port);
    console.info(`[TaskBoard] Server listening on ${targetLabel} (${env.nodeEnv})`);

    if (startupConfigErrors.length === 0) {
      verifyEmailTransport().catch((err) => {
        console.error('[TaskBoard Email] Startup verification error:', err?.message || err);
      });
    }
  };

  const server = app.listen(...listenArgs, onListening);
  server.on('error', (err) => {
    console.error('[TaskBoard] HTTP server error:', err);
    process.exit(1);
  });

  if (startupConfigErrors.length === 0) {
    await connectWithRetry();
  }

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
