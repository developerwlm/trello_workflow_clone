export const API_SECURITY_POLICIES = Object.freeze({
  defaultDeny: true,
  requireCsrfCheckOnMutations: true,
  sanitizeOperatorKeys: true,
  enforceStrictCors: true,
  maxJsonBodyLimit: '100kb',
});

export default API_SECURITY_POLICIES;
