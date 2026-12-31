import AppError from '../../utils/AppError.js';
import { getPermissionsForContext } from './rolePolicy.js';

export function hasPermission(context, requiredPermission) {
  if (!requiredPermission) return false;
  const perms = getPermissionsForContext(context);
  return perms.has(requiredPermission);
}

export function assertPermission(context, requiredPermission, errorMessage = 'Access denied') {
  if (!hasPermission(context, requiredPermission)) {
    throw new AppError(errorMessage, 403);
  }
}

export default {
  hasPermission,
  assertPermission,
};
