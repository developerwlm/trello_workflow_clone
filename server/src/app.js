import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import mongoose from 'mongoose';
import env from './config/env.js';
import corsOptions from './config/cors.js';
import passport, { configurePassport } from './config/passport.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiLimiter } from './middleware/rateLimit.js';
import authRoutes from './routes/authRoutes.js';
import automationRoutes from './routes/automationRoutes.js';
import boardRoutes from './routes/boardRoutes.js';
import cardRoutes from './routes/cardRoutes.js';
import commentRoutes from './routes/commentRoutes.js';
import listRoutes from './routes/listRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import securityRoutes from './routes/securityRoutes.js';
import userRoutes from './routes/userRoutes.js';
import workspaceRoutes from './routes/workspaceRoutes.js';
import attachSecurityContext from './security/gateway/securityContext.js';
import {
  buildSecurityHeadersMiddleware,
  extraSecurityHeaders,
} from './security/gateway/securityHeaders.js';
import {
  requestValidationPipeline,
  trackApiRequestMetric,
} from './security/gateway/requestValidation.js';

export function createApp() {
  const app = express();
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  const clientIndexPath = path.join(clientDistDir, 'index.html');

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  app.use(attachSecurityContext);
  app.use(buildSecurityHeadersMiddleware());
  app.use(extraSecurityHeaders);
  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());

  configurePassport();
  app.use(passport.initialize());

  app.use('/api', trackApiRequestMetric);
  app.use('/api', requestValidationPipeline);
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    const dbReady = mongoose.connection.readyState === 1;
    res.status(dbReady ? 200 : 503).json({
      success: dbReady,
      status: dbReady ? 'ok' : 'degraded',
      database: dbReady ? 'connected' : 'disconnected',
      service: 'taskboard-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api', (req, res, next) => {
    if (req.path === '/health' || req.path === '/auth/providers') {
      return next();
    }
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message:
          'Database is temporarily unavailable. Verify MongoDB Atlas credentials and Network Access.',
        errors: null,
      });
    }
    return next();
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/boards', boardRoutes);
  app.use('/api/lists', listRoutes);
  app.use('/api/cards', cardRoutes);
  app.use('/api/comments', commentRoutes);
  app.use('/api/automations', automationRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/workspaces', workspaceRoutes);
  app.use('/api/security', securityRoutes);

  app.use('/api', notFoundHandler);

  const shouldServeClient =
    !env.isTest &&
    (env.isProd || process.env.SERVE_CLIENT === 'true') &&
    fs.existsSync(clientIndexPath);

  if (shouldServeClient) {
    app.use(
      express.static(clientDistDir, {
        index: false,
        dotfiles: 'ignore',
        maxAge: '1d',
        setHeaders(res, filePath) {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );

    app.get('*', (req, res, next) => {
      if (
        req.path === '/api' ||
        req.path.startsWith('/api/') ||
        req.path.startsWith('/assets/') ||
        path.basename(req.path).startsWith('.')
      ) {
        return next();
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      return res.sendFile(clientIndexPath);
    });
  } else {
    app.get('/', (_req, res) => {
      const dbReady = mongoose.connection.readyState === 1;
      res.status(200).json({
        success: true,
        service: 'taskboard-api',
        status: 'running',
        database: dbReady ? 'connected' : 'disconnected',
        health: '/api/health',
      });
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp;
