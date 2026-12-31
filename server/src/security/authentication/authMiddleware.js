import AppError from '../../utils/AppError.js';
import asyncHandler from '../../utils/asyncHandler.js';
import { validateRequestIdentity } from './tokenValidation.js';

export const authenticateZeroTrust = asyncHandler(async (req, _res, next) => {
  const { user, sessionId } = await validateRequestIdentity(req);
  req.user = user;
  req.sessionId = sessionId;
  if (req.security) {
    req.security.userId = user._id.toString();
    req.security.securityRole = user.securityRole || 'user';
  }
  next();
});

export const requireSecurityAdmin = asyncHandler(async (req, _res, next) => {
  if (!req.user || req.user.securityRole !== 'security_admin') {
    throw new AppError(
      'Access denied: security administrator privileges required',
      403
    );
  }
  next();
});

export default authenticateZeroTrust;
