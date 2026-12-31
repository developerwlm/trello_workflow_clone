import AppError from '../../utils/AppError.js';
import securityConfig from '../policies/securityConfiguration.js';
import { assessAndRecordSecurityEvent } from '../monitoring/threatDetection.js';

export function checkAccountLockout(user) {
  if (!user) return;
  if (user.accountStatus === 'suspended') {
    throw new AppError('Account has been suspended by an administrator', 403);
  }
  if (user.accountStatus === 'locked') {
    if (user.lockUntil && user.lockUntil > new Date()) {
      const remainingMin = Math.max(1, Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000));
      throw new AppError(
        `Account temporarily locked due to repeated failed attempts. Try again in ${remainingMin} minute(s) or reset your password.`,
        423
      );
    }
    // Temporary lockout window expired; auto-recover status on next attempt
    user.accountStatus = 'active';
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
  } else if (user.lockUntil && user.lockUntil > new Date()) {
    const remainingMin = Math.max(1, Math.ceil((user.lockUntil.getTime() - Date.now()) / 60000));
    throw new AppError(
      `Account temporarily locked due to repeated failed attempts. Try again in ${remainingMin} minute(s).`,
      423
    );
  }
}

export async function recordFailedLoginAttempt(user, reqContext = {}, reason = 'invalid_password') {
  if (!user) {
    await assessAndRecordSecurityEvent({
      userEmail: reqContext.attemptedEmail || '',
      action: 'auth.login.failed',
      resourceType: 'auth',
      outcome: 'denied',
      signals: [],
      signalType: 'failed_auth',
      reqContext,
      details: { reason: 'unknown_user' },
    });
    return { locked: false };
  }

  user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
  const maxAttempts = securityConfig.maxFailedLoginAttempts;
  const signals = [];
  let locked = false;

  if (user.failedLoginAttempts >= maxAttempts) {
    user.accountStatus = 'locked';
    user.lockUntil = new Date(Date.now() + securityConfig.accountLockoutMs);
    locked = true;
    signals.push('FAILED_LOGIN_REPEATED', 'LOCKED_ACCOUNT_ATTEMPT');
  } else if (user.failedLoginAttempts >= 3) {
    signals.push('FAILED_LOGIN_REPEATED');
  }

  await user.save();

  await assessAndRecordSecurityEvent({
    user,
    userId: user._id,
    action: locked ? 'auth.account.locked' : 'auth.login.failed',
    resourceType: 'User',
    resourceId: user._id.toString(),
    outcome: 'denied',
    signals,
    signalType: 'failed_auth',
    reqContext,
    details: { reason, failedAttempts: user.failedLoginAttempts },
    incidentCategory: 'brute_force_login',
    incidentTitle: `Repeated failed logins triggered account lockout for ${user.username || user._id}`,
  });

  return { locked };
}

export async function clearFailedLoginAttempts(user) {
  if (!user) return;
  if (
    (user.failedLoginAttempts && user.failedLoginAttempts > 0) ||
    user.lockUntil ||
    user.accountStatus === 'locked'
  ) {
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    if (user.accountStatus === 'locked') {
      user.accountStatus = 'active';
    }
    await user.save();
  }
}

export default {
  checkAccountLockout,
  recordFailedLoginAttempt,
  clearFailedLoginAttempts,
};
