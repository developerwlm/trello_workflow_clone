import User from '../../models/User.js';
import AppError from '../../utils/AppError.js';
import { recordSecurityAudit } from '../audit/auditLogger.js';

export async function revokeAllUserSessions(targetUserId, actor, reason = 'security_action', reqContext = {}) {
  const user = await User.findById(targetUserId).select('+refreshTokenHashes');
  if (!user) {
    throw new AppError('Target user not found', 404);
  }

  user.refreshTokenHashes = [];
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await recordSecurityAudit({
    user: actor,
    action: 'security.emergency.sessions_revoked',
    resourceType: 'User',
    resourceId: user._id.toString(),
    outcome: 'success',
    riskLevel: 'MEDIUM',
    requestId: reqContext.requestId || '',
    ip: reqContext.ip || '',
    userAgent: reqContext.userAgent || '',
    details: { reason },
  });

  return user;
}

export async function setAccountSecurityStatus(targetUserId, nextStatus, actor, reason = '', reqContext = {}) {
  if (!['active', 'locked', 'suspended'].includes(nextStatus)) {
    throw new AppError('Invalid account status', 400);
  }
  if (actor && actor._id.toString() === String(targetUserId) && nextStatus !== 'active') {
    throw new AppError('Security administrators cannot lock or suspend their own account', 400);
  }

  const user = await User.findById(targetUserId).select('+refreshTokenHashes +failedLoginAttempts +lockUntil');
  if (!user) {
    throw new AppError('Target user not found', 404);
  }

  user.accountStatus = nextStatus;
  if (nextStatus === 'active') {
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
  } else {
    user.refreshTokenHashes = [];
    user.tokenVersion = (user.tokenVersion || 0) + 1;
  }
  await user.save();

  await recordSecurityAudit({
    user: actor,
    action: `security.emergency.account_${nextStatus}`,
    resourceType: 'User',
    resourceId: user._id.toString(),
    outcome: 'success',
    riskLevel: nextStatus === 'active' ? 'LOW' : 'HIGH',
    requestId: reqContext.requestId || '',
    ip: reqContext.ip || '',
    userAgent: reqContext.userAgent || '',
    details: { reason },
  });

  return user;
}

export default {
  revokeAllUserSessions,
  setAccountSecurityStatus,
};
