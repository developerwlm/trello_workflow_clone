import crypto from 'crypto';
import env from '../../config/env.js';
import User from '../../models/User.js';
import {
  hashToken,
  parseDurationToMs,
  setAuthCookies,
  signAccessToken,
  signRefreshToken,
} from '../../utils/tokens.js';
import { maskIpAddress } from '../encryption/dataMasking.js';

const MAX_ACTIVE_REFRESH_TOKENS = 10;

export async function issueSessionWithContext(user, res, reqContext = {}, existingUserWithTokens = null) {
  const targetUser =
    existingUserWithTokens || (await User.findById(user._id).select('+refreshTokenHashes'));

  const sessionId = crypto.randomUUID();
  const accessToken = signAccessToken(targetUser, sessionId);
  const refreshToken = signRefreshToken(targetUser, sessionId);
  const refreshExpiresMs = parseDurationToMs(env.jwtRefreshExpiresIn, 7 * 24 * 60 * 60 * 1000);
  const now = new Date();
  const ipMasked = maskIpAddress(reqContext.ip || '');
  const userAgent = String(reqContext.userAgent || '').slice(0, 200);

  const validEntries = (targetUser.refreshTokenHashes || []).filter(
    (entry) => entry.expiresAt && entry.expiresAt > now
  );

  validEntries.push({
    tokenHash: hashToken(refreshToken),
    sessionId,
    ipMasked,
    userAgent,
    createdAt: now,
    lastActiveAt: now,
    expiresAt: new Date(Date.now() + refreshExpiresMs),
  });

  targetUser.refreshTokenHashes = validEntries.slice(-MAX_ACTIVE_REFRESH_TOKENS);
  targetUser.lastLoginAt = now;
  targetUser.lastLoginIpMasked = ipMasked;
  await targetUser.save();

  setAuthCookies(res, accessToken, refreshToken);
  return { user: targetUser, sessionId };
}

export default {
  issueSessionWithContext,
};
