import createApp from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import env, { validateEnv } from './config/env.js';
import { verifyEmailTransport } from './utils/email.js';

async function startServer() {
  validateEnv();

  await connectDB(env.mongoUri);
  console.info(`[TaskBoard] Connected to MongoDB`);

  const app = createApp();
  const host = (process.env.HOST || '').trim() || '0.0.0.0';

  const server = app.listen(env.port, host, () => {
    console.info(
      `[TaskBoard] Server listening on http://${host}:${env.port} (${env.nodeEnv})`
    );
    verifyEmailTransport().catch((err) => {
      console.error('[TaskBoard Email] Startup verification error:', err?.message || err);
    });
  });

  const shutdown = async (signal) => {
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
