import env from '../config/env.js';
import { isGoogleOAuthConfigured } from '../config/passport.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { isEmailConfigured, sendPasswordResetEmail } from '../utils/email.js';
import { generateUniqueUsername } from '../utils/username.js';
import {
  ACCESS_COOKIE_NAME,
  clearAuthCookies,
  generateResetToken,
  hashToken,
  REFRESH_COOKIE_NAME,
  verifyAccessToken,
  verifyRefreshToken,
} from '../utils/tokens.js';
import { recordSecurityAudit } from '../security/audit/auditLogger.js';
import { signMfaChallengeToken } from '../security/authentication/mfaService.js';
import { hashPassword, verifyPassword } from '../security/authentication/passwordSecurity.js';
import { issueSessionWithContext } from '../security/authentication/sessionManager.js';
import { assessAndRecordSecurityEvent } from '../security/monitoring/threatDetection.js';
import {
  checkAccountLockout,
  clearFailedLoginAttempts,
  recordFailedLoginAttempt,
} from '../security/protection/bruteForceProtection.js';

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

  const passwordHash = await hashPassword(password);
  const username = await generateUniqueUsername(email || name);
  const user = await User.create({
    name,
    username,
    email,
    passwordHash,
    passwordChangedAt: new Date(),
  });

  await issueSessionWithContext(user, res, req.security || {});

  await recordSecurityAudit({
    user,
    action: 'auth.register',
    resourceType: 'User',
    resourceId: user._id.toString(),
    outcome: 'success',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
  });

  res.status(201).json({
    success: true,
    user: user.toSafeObject(),
  });
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select(
    '+passwordHash +refreshTokenHashes +failedLoginAttempts +lockUntil'
  );
  if (!user) {
    await recordFailedLoginAttempt(null, {
      ...(req.security || {}),
      attemptedEmail: email,
    });
    throw new AppError('Invalid email or password', 401);
  }

  checkAccountLockout(user);

  if (!user.passwordHash) {
    throw new AppError(
      'This account uses Google Sign-In. Please click "Continue with Google" or reset your password.',
      401
    );
  }

  const pwCheck = await verifyPassword(password, user.passwordHash);
  if (!pwCheck.valid) {
    await recordFailedLoginAttempt(user, req.security || {}, 'invalid_password');
    throw new AppError('Invalid email or password', 401);
  }

  if (pwCheck.needsRehash) {
    user.passwordHash = await hashPassword(password);
  }

  await clearFailedLoginAttempts(user);

  // Zero-Trust MFA challenge step when enabled on account
  if (user.mfa?.enabled) {
    await recordSecurityAudit({
      user,
      action: 'auth.login.mfa_challenged',
      resourceType: 'User',
      resourceId: user._id.toString(),
      outcome: 'success',
      requestId: req.requestId,
      ip: req.security?.ip || '',
      userAgent: req.security?.userAgent || '',
    });

    return res.status(200).json({
      success: true,
      mfaRequired: true,
      mfaChallengeToken: signMfaChallengeToken(user),
      message: 'Two-factor authentication code required',
    });
  }

  await issueSessionWithContext(user, res, req.security || {}, user);

  await recordSecurityAudit({
    user,
    action: 'auth.login.success',
    resourceType: 'User',
    resourceId: user._id.toString(),
    outcome: 'success',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
  });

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

  checkAccountLockout(user);

  const incomingHash = hashToken(rawRefreshToken);
  const now = new Date();
  const matchingEntry = (user.refreshTokenHashes || []).find(
    (entry) => entry.tokenHash === incomingHash && entry.expiresAt > now
  );

  if (!matchingEntry) {
    // Reuse or revoked refresh token detected: revoke all sessions and escalate incident
    user.refreshTokenHashes = [];
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    clearAuthCookies(res);

    await assessAndRecordSecurityEvent({
      user,
      userId: user._id,
      action: 'auth.refresh.reuse_detected',
      resourceType: 'User',
      resourceId: user._id.toString(),
      outcome: 'denied',
      signals: ['AUTH_DENIED_ACCESS', 'LOCKED_ACCOUNT_ATTEMPT'],
      signalType: 'failed_auth',
      reqContext: req.security || {},
      details: { reason: 'Refresh token reuse or revoked session replay' },
      incidentCategory: 'refresh_token_reuse',
      incidentTitle: `Refresh token reuse detected for ${user.username || user._id}`,
    });

    throw new AppError('Refresh token has been revoked or reused', 401);
  }

  user.refreshTokenHashes = user.refreshTokenHashes.filter(
    (entry) => entry.tokenHash !== incomingHash && entry.expiresAt > now
  );

  await issueSessionWithContext(user, res, req.security || {}, user);

  res.status(200).json({
    success: true,
    user: user.toSafeObject(),
  });
});

export const logout = asyncHandler(async (req, res) => {
  const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
  let actorUser = null;

  if (rawRefreshToken) {
    try {
      const payload = verifyRefreshToken(rawRefreshToken);
      if (payload?.sub) {
        const user = await User.findById(payload.sub).select('+refreshTokenHashes');
        if (user) {
          actorUser = user;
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

  if (actorUser) {
    await recordSecurityAudit({
      user: actorUser,
      action: 'auth.logout',
      resourceType: 'User',
      resourceId: actorUser._id.toString(),
      outcome: 'success',
      requestId: req.requestId,
      ip: req.security?.ip || '',
      userAgent: req.security?.userAgent || '',
    });
  }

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
        const tokenValid =
          user &&
          user.accountStatus === 'active' &&
          (typeof payload.tv !== 'number' || payload.tv === (user.tokenVersion ?? 0));

        if (tokenValid) {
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

  try {
    checkAccountLockout(req.user);
  } catch {
    return res.redirect(`${env.clientUrl}/login?error=account_restricted`);
  }

  if (req.user.mfa?.enabled) {
    const challenge = signMfaChallengeToken(req.user);
    return res.redirect(`${env.clientUrl}/login?mfa=${encodeURIComponent(challenge)}`);
  }

  await issueSessionWithContext(req.user, res, req.security || {});
  await recordSecurityAudit({
    user: req.user,
    action: 'auth.login.google',
    resourceType: 'User',
    resourceId: req.user._id.toString(),
    outcome: 'success',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
  });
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
      await recordSecurityAudit({
        user,
        action: 'auth.password_reset.requested',
        resourceType: 'User',
        resourceId: user._id.toString(),
        outcome: 'success',
        requestId: req.requestId,
        ip: req.security?.ip || '',
        userAgent: req.security?.userAgent || '',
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
  const passwordHash = await hashPassword(password);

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
        refreshTokenHashes: [],
        failedLoginAttempts: 0,
        lockUntil: null,
        passwordChangedAt: new Date(),
      },
      $inc: { tokenVersion: 1 },
    },
    { new: true }
  );

  if (!user) {
    throw new AppError('Password reset token is invalid or has expired', 400);
  }

  if (user.accountStatus === 'locked') {
    user.accountStatus = 'active';
    await user.save();
  }

  clearAuthCookies(res);

  await recordSecurityAudit({
    user,
    action: 'auth.password_reset.completed',
    resourceType: 'User',
    resourceId: user._id.toString(),
    outcome: 'success',
    riskLevel: 'MEDIUM',
    requestId: req.requestId,
    ip: req.security?.ip || '',
    userAgent: req.security?.userAgent || '',
  });

  res.status(200).json({
    success: true,
    message: 'Password has been reset successfully. You can now log in.',
  });
});
