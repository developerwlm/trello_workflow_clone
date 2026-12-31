import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';

export const ACCESS_COOKIE_NAME = 'tb_access_token';
export const REFRESH_COOKIE_NAME = 'tb_refresh_token';

export function parseDurationToMs(duration, fallbackMs) {
  if (typeof duration === 'number' && Number.isFinite(duration)) {
    return duration * 1000;
  }
  if (typeof duration !== 'string') return fallbackMs;

  const match = /^(\d+)\s*(ms|s|m|h|d)$/i.exec(duration.trim());
  if (!match) return fallbackMs;

  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };

  return value * multipliers[unit];
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function signAccessToken(user, sessionId = null) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      sid: sessionId || undefined,
      tv: user.tokenVersion ?? 0,
      type: 'access',
    },
    env.jwtAccessSecret,
    { expiresIn: env.jwtAccessExpiresIn }
  );
}

export function signRefreshToken(user, tokenId = crypto.randomUUID()) {
  return jwt.sign(
    {
      sub: user._id.toString(),
      jti: tokenId,
      type: 'refresh',
    },
    env.jwtRefreshSecret,
    { expiresIn: env.jwtRefreshExpiresIn }
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwtAccessSecret);
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, env.jwtRefreshSecret);
}

export function generateResetToken(ttlMinutes = env.passwordResetTtlMinutes) {
  const safeTtlMinutes =
    Number.isFinite(Number(ttlMinutes)) && Number(ttlMinutes) > 0
      ? Math.floor(Number(ttlMinutes))
      : 60;
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + safeTtlMinutes * 60 * 1000);
  return { rawToken, tokenHash, expiresAt, ttlMinutes: safeTtlMinutes };
}

function getBaseCookieOptions() {
  const options = {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'lax',
  };
  if (env.cookieDomain) {
    options.domain = env.cookieDomain;
  }
  return options;
}

export function setAuthCookies(res, accessToken, refreshToken) {
  const base = getBaseCookieOptions();
  const accessMaxAge = parseDurationToMs(env.jwtAccessExpiresIn, 15 * 60 * 1000);
  const refreshMaxAge = parseDurationToMs(env.jwtRefreshExpiresIn, 7 * 24 * 60 * 60 * 1000);

  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    ...base,
    path: '/',
    maxAge: accessMaxAge,
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...base,
    path: '/api/auth',
    maxAge: refreshMaxAge,
  });
}

export function clearAuthCookies(res) {
  const base = getBaseCookieOptions();
  res.clearCookie(ACCESS_COOKIE_NAME, { ...base, path: '/' });
  res.clearCookie(REFRESH_COOKIE_NAME, { ...base, path: '/api/auth' });
}
