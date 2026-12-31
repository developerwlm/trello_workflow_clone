import { Router } from 'express';
import passport from 'passport';
import { z } from 'zod';
import env from '../config/env.js';
import { isGoogleOAuthConfigured } from '../config/passport.js';
import {
  forgotPassword,
  getMe,
  getProviders,
  getSession,
  googleCallback,
  login,
  logout,
  refresh,
  register,
  resetPassword,
} from '../controllers/authController.js';
import requireAuth from '../middleware/auth.js';
import { authLimiter, passwordResetLimiter } from '../middleware/rateLimit.js';
import validate from '../middleware/validate.js';

const router = Router();

const registerSchema = {
  body: z.object({
    name: z
      .string({ required_error: 'Name is required' })
      .trim()
      .min(1, 'Name is required')
      .max(100, 'Name must be 100 characters or fewer'),
    email: z
      .string({ required_error: 'Email is required' })
      .trim()
      .toLowerCase()
      .email('Please provide a valid email address')
      .max(254, 'Email is too long'),
    password: z
      .string({ required_error: 'Password is required' })
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be 128 characters or fewer'),
  }),
};

const loginSchema = {
  body: z.object({
    email: z
      .string({ required_error: 'Email is required' })
      .trim()
      .toLowerCase()
      .email('Please provide a valid email address'),
    password: z
      .string({ required_error: 'Password is required' })
      .min(1, 'Password is required')
      .max(128, 'Password is too long'),
  }),
};

const forgotPasswordSchema = {
  body: z.object({
    email: z
      .string({ required_error: 'Email is required' })
      .trim()
      .toLowerCase()
      .email('Please provide a valid email address'),
  }),
};

const resetPasswordSchema = {
  body: z.object({
    token: z
      .string({ required_error: 'Reset token is required' })
      .trim()
      .min(1, 'Reset token is required'),
    password: z
      .string({ required_error: 'New password is required' })
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be 128 characters or fewer'),
  }),
};

function ensureGoogleOAuth(req, res, next) {
  if (!isGoogleOAuthConfigured()) {
    if (req.accepts('html')) {
      return res.redirect(`${env.clientUrl}/login?error=google_not_configured`);
    }
    return res.status(503).json({
      success: false,
      message: 'Google OAuth is not configured on this server.',
      errors: null,
    });
  }
  return next();
}

router.get('/providers', getProviders);
router.get('/session', getSession);
router.post('/register', authLimiter, validate(registerSchema), register);
router.post('/login', authLimiter, validate(loginSchema), login);
router.post('/refresh', refresh);
router.post('/logout', logout);
router.get('/me', requireAuth, getMe);
router.post(
  '/forgot-password',
  passwordResetLimiter,
  validate(forgotPasswordSchema),
  forgotPassword
);
router.post(
  '/reset-password',
  passwordResetLimiter,
  validate(resetPasswordSchema),
  resetPassword
);

router.get(
  '/google',
  ensureGoogleOAuth,
  passport.authenticate('google', {
    scope: ['profile', 'email'],
    session: false,
    prompt: 'select_account',
  })
);

router.get(
  '/google/callback',
  ensureGoogleOAuth,
  (req, res, next) => {
    passport.authenticate('google', { session: false }, (err, user) => {
      if (err || !user) {
        const reason = encodeURIComponent(err?.message || 'google_auth_failed');
        return res.redirect(`${env.clientUrl}/login?error=${reason}`);
      }
      req.user = user;
      return next();
    })(req, res, next);
  },
  googleCallback
);

export default router;
