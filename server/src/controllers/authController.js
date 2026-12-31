import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import env from '../config/env.js';
import { isGoogleOAuthConfigured } from '../config/passport.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isEmailConfigured, sendPasswordResetEmail } from '../utils/email.js';
import { generateUniqueUsername } from '../utils/username.js';
import {
  clearAuthCookies,
  generateResetToken,
  hashToken,
  parseDurationToMs,
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../utils/tokens.js';

const BCRYPT_ROUNDS = 12;
const MAX_ACTIVE_REFRESH_TOKENS = 10;

async function issueSessionForUser(user, res, existingUserWithTokens = null) {
  const targetUser =
    existingUserWithTokens || (await User.findById(user._id).select('+refreshTokenHashes'));

  const sessionId = crypto.randomUUID();
  const accessToken = signAccessToken(targetUser, sessionId);
  const refreshToken = signRefreshToken(targetUser, sessionId);
  const refreshExpiresMs = parseDurationToMs(env.jwtRefreshExpiresIn, 7 * 24 * 60 * 60 * 1000);
  const now = new Date();

  const validEntries = (targetUser.refreshTokenHashes || []).filter(
    (entry) => entry.expiresAt && entry.expiresAt > now
  );

  validEntries.push({
    tokenHash: hashToken(refreshToken),
    sessionId,
    expiresAt: new Date(Date.now() + refreshExpiresMs),
  });

  // Keep only most recent N active refresh sessions
  targetUser.refreshTokenHashes = validEntries.slice(-MAX_ACTIVE_REFRESH_TOKENS);
  await targetUser.save();

  setAuthCookies(res, accessToken, refreshToken);
  return targetUser;
}

export const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;

  const existing = await User.findOne({ email }).select('+passwordHash');
  if (existing) {
    if (!existing.passwordHash && existing.googleId) {
      throw new AppError(
        'An account with this email already exists via Google Sign-In. Please continue with Google or reset your password.',
        409
      );
    }
    throw new AppError('An account with this email already exists', 409);
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const username = await generateUniqueUsername(email || name);
  const user = await User.create({
    name,
    username,
    email,
    passwordHash,
  });

  await issueSessionForUser(user, res);

  res.status(201).json({
    success: true,
    user: user.toSafeObject(),
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select('+passwordHash +refreshTokenHashes');
  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  if (!user.passwordHash) {
    throw new AppError(
      'This account uses Google Sign-In. Please click "Continue with Google" or reset your password.',
      401
    );
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    throw new AppError('Invalid email or password', 401);
  }

  await issueSessionForUser(user, res, user);

  res.status(200).json({
    success: true,
    user: user.toSafeObject(),
  });
});

export const refresh = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!rawRefreshToken) {
    clearAuthCookies(res);
    throw new AppError('Refresh token missing', 401);
  }

  let payload;
  try {
    payload = verifyRefreshToken(rawRefreshToken);
  } catch {
    clearAuthCookies(res);
    throw new AppError('Invalid or expired refresh token', 401);
  }

  if (payload?.type !== 'refresh' || !payload?.sub) {
    clearAuthCookies(res);
    throw new AppError('Invalid refresh token payload', 401);
  }

  const user = await User.findById(payload.sub).select('+refreshTokenHashes');
  if (!user) {
    clearAuthCookies(res);
    throw new AppError('User account no longer exists', 401);
  }

  const incomingHash = hashToken(rawRefreshToken);
  const now = new Date();
  const matchingEntry = (user.refreshTokenHashes || []).find(
    (entry) => entry.tokenHash === incomingHash && entry.expiresAt > now
  );

  if (!matchingEntry) {
    // Reuse or revoked refresh token detected: revoke all sessions for safety
    user.refreshTokenHashes = [];
    await user.save();
    clearAuthCookies(res);
    throw new AppError('Refresh token has been revoked or reused', 401);
  }

  // Rotate refresh token: remove used token hash before issuing new pair
  user.refreshTokenHashes = user.refreshTokenHashes.filter(
    (entry) => entry.tokenHash !== incomingHash && entry.expiresAt > now
  );

  await issueSessionForUser(user, res, user);

  res.status(200).json({
    success: true,
    user: user.toSafeObject(),
  });
});

export const logout = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];

  if (rawRefreshToken) {
    try {
      const payload = verifyRefreshToken(rawRefreshToken);
      if (payload?.sub) {
        const user = await User.findById(payload.sub).select('+refreshTokenHashes');
        if (user) {
          const incomingHash = hashToken(rawRefreshToken);
          user.refreshTokenHashes = (user.refreshTokenHashes || []).filter(
            (entry) => entry.tokenHash !== incomingHash
          );
          await user.save();
        }
      }
    } catch {
      // Ignore expired/invalid refresh cookie during logout
    }
  }

  clearAuthCookies(res);

  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
  });
});

export const getMe = asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    user: req.user.toSafeObject(),
  });
});

export const getSession = asyncHandler(async (req, res) => {
  const accessToken = req.cookies?.[ACCESS_COOKIE_NAME];
  const hasRefreshCookie = Boolean(req.cookies?.[REFRESH_COOKIE_NAME]);

  if (accessToken) {
    try {
      const payload = verifyAccessToken(accessToken);
      if (payload?.type === 'access' && payload?.sub) {
        const user = await User.findById(payload.sub);
        if (user) {
          if (!user.username) {
            user.username = await generateUniqueUsername(user.email || user.name, user._id);
            await user.save();
          }
          return res.status(200).json({
            success: true,
            authenticated: true,
            hasRefreshCookie,
            user: user.toSafeObject(),
          });
        }
      }
    } catch {
      // Access token expired or invalid; fall through to report refresh hint
    }
  }

  return res.status(200).json({
    success: true,
    authenticated: false,
    hasRefreshCookie,
    user: null,
  });
});

export const getProviders = asyncHandler(async (_req, res) => {
  res.status(200).json({
    success: true,
    providers: {
      google: isGoogleOAuthConfigured(),
    },
  });
});

export const googleCallback = asyncHandler(async (req, res) => {
  if (!req.user) {
    return res.redirect(`${env.clientUrl}/login?error=google_auth_failed`);
  }

  await issueSessionForUser(req.user, res);
  return res.redirect(`${env.clientUrl}/boards`);
});

export const forgotPassword = asyncHandler(async (req, res) => {
  if (env.isProd && !isEmailConfigured()) {
    throw new AppError(
      'Password reset email service is not configured on this server.',
      503
    );
  }

  const { email } = req.body;
  const user = await User.findOne({ email }).select(
    '+resetPasswordTokenHash +resetPasswordExpiresAt'
  );

  if (user) {
    const prevTokenHash = user.resetPasswordTokenHash ?? null;
    const prevExpiresAt = user.resetPasswordExpiresAt ?? null;

    const { rawToken, tokenHash, expiresAt, ttlMinutes } = generateResetToken();
    user.resetPasswordTokenHash = tokenHash;
    user.resetPasswordExpiresAt = expiresAt;
    await user.save();

    const resetUrl = `${env.clientUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
    try {
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        resetUrl,
        ttlMinutes,
      });
    } catch (err) {
      user.resetPasswordTokenHash = prevTokenHash;
      user.resetPasswordExpiresAt = prevExpiresAt;
      await user.save().catch(() => {});

      console.error(
        '[TaskBoard Email] Failed to send password reset email:',
        err?.message || err
      );
      throw new AppError(
        'Unable to send password reset email right now. Please try again later.',
        503
      );
    }
  }

  res.status(200).json({
    success: true,
    message: 'If an account with that email exists, a password reset link has been sent.',
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const { token, password } = req.body;
  const tokenHash = hashToken(token);
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

  const user = await User.findOneAndUpdate(
    {
      resetPasswordTokenHash: tokenHash,
      resetPasswordExpiresAt: { $gt: new Date() },
    },
    {
      $set: {
        passwordHash,
        resetPasswordTokenHash: null,
        resetPasswordExpiresAt: null,
        // Invalidate all active refresh sessions after password reset
        refreshTokenHashes: [],
      },
      $inc: { tokenVersion: 1 },
    },
    { new: true }
  );

  if (!user) {
    throw new AppError('Password reset token is invalid or has expired', 400);
  }

  clearAuthCookies(res);

  res.status(200).json({
    success: true,
    message: 'Password has been reset successfully. You can now log in.',
  });
});
