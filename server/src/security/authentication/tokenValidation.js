import User from '../../models/User.js';
import AppError from '../../utils/AppError.js';
import { ACCESS_COOKIE_NAME, verifyAccessToken } from '../../utils/tokens.js';
import { generateUniqueUsername } from '../../utils/username.js';

export function extractAccessToken(req) {
  const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME];
  if (cookieToken) return cookieToken;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

export async function validateRequestIdentity(req) {
  const token = extractAccessToken(req);
  if (!token) {
    throw new AppError('Authentication required', 401);
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new AppError('Invalid or expired access token', 401);
  }

  if (payload?.type !== 'access' || !payload?.sub) {
    throw new AppError('Invalid access token payload', 401);
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw new AppError('User account no longer exists', 401);
  }

  if (user.accountStatus === 'suspended' || user.accountStatus === 'locked') {
    throw new AppError(
      `Account is currently ${user.accountStatus}. Contact a security administrator.`,
      403
    );
  }

  if (typeof payload.tv === 'number' && payload.tv !== (user.tokenVersion ?? 0)) {
    throw new AppError('Session is no longer valid. Please log in again.', 401);
  }

  if (!user.username) {
    user.username = await generateUniqueUsername(user.email || user.name, user._id);
    await user.save();
  }

  return {
    user,
    sessionId: payload.sid || null,
    payload,
  };
}

export default {
  extractAccessToken,
  validateRequestIdentity,
};
