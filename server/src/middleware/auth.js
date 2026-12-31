import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import asyncHandler from '../utils/asyncHandler.js';
import { ACCESS_COOKIE_NAME, verifyAccessToken } from '../utils/tokens.js';
import { generateUniqueUsername } from '../utils/username.js';

export const requireAuth = asyncHandler(async (req, _res, next) => {
  let token = req.cookies?.[ACCESS_COOKIE_NAME];

  if (!token) {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    }
  }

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

  if (typeof payload.tv === 'number' && payload.tv !== (user.tokenVersion ?? 0)) {
    throw new AppError('Session is no longer valid. Please log in again.', 401);
  }

  if (!user.username) {
    user.username = await generateUniqueUsername(user.email || user.name, user._id);
    await user.save();
  }

  req.user = user;
  req.sessionId = payload.sid || null;
  next();
});

export default requireAuth;
