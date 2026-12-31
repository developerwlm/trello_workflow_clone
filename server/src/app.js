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

export function createApp({ startupConfigErrors = [] } = {}) {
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

  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.vary('Origin');
    res.vary('Cookie');

    const fetchMode = String(req.headers['sec-fetch-mode'] || '').toLowerCase();
    const fetchDest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
    const allowBrowserNavigate =
      req.path === '/health' ||
      req.path === '/auth/google' ||
      req.path === '/auth/google/callback' ||
      /^\/security\/documents\/[^/]+\/(view|download)$/.test(req.path);

    if (
      env.isProd &&
      fetchMode === 'navigate' &&
      fetchDest === 'document' &&
      !allowBrowserNavigate
    ) {
      return res.status(403).json({
        success: false,
        message: 'Private API endpoint: direct browser navigation is not allowed.',
        errors: null,
      });
    }

    return next();
  });

  app.use('/api', trackApiRequestMetric);
  app.use('/api', requestValidationPipeline);
  app.use('/api', apiLimiter);

  app.get('/api/health', (_req, res) => {
    if (startupConfigErrors.length > 0) {
      return res.status(503).json({
        success: false,
        status: 'misconfigured',
        database: 'disconnected',
        missingConfig: startupConfigErrors,
        service: 'taskboard-api',
        timestamp: new Date().toISOString(),
      });
    }
    const dbReady = mongoose.connection.readyState === 1;
    return res.status(dbReady ? 200 : 503).json({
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
    if (startupConfigErrors.length > 0) {
      return res.status(503).json({
        success: false,
        message: `Server configuration incomplete: ${startupConfigErrors.join(', ')}`,
        errors: startupConfigErrors,
      });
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
      res.status(startupConfigErrors.length > 0 ? 503 : 200).json({
        success: startupConfigErrors.length === 0,
        service: 'taskboard-api',
        status: startupConfigErrors.length > 0 ? 'misconfigured' : 'running',
        database: dbReady ? 'connected' : 'disconnected',
        ...(startupConfigErrors.length > 0 ? { missingConfig: startupConfigErrors } : {}),
        health: '/api/health',
      });
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp;
