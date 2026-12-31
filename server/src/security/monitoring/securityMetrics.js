const metricsState = {
  startedAt: new Date().toISOString(),
  totalApiRequests: 0,
  blockedRequests: 0,
  rateLimitEvents: 0,
  validationFailures: 0,
  authFailures: 0,
  injectionAttempts: 0,
  csrfBlocks: 0,
};

export function incrementMetric(key, amount = 1) {
  if (Object.prototype.hasOwnProperty.call(metricsState, key) && typeof metricsState[key] === 'number') {
    metricsState[key] += amount;
  }
}

export function getRuntimeSecurityMetrics() {
  return { ...metricsState };
}

export function resetRuntimeSecurityMetrics() {
  metricsState.startedAt = new Date().toISOString();
  metricsState.totalApiRequests = 0;
  metricsState.blockedRequests = 0;
  metricsState.rateLimitEvents = 0;
  metricsState.validationFailures = 0;
  metricsState.authFailures = 0;
  metricsState.injectionAttempts = 0;
  metricsState.csrfBlocks = 0;
}

export default {
  incrementMetric,
  getRuntimeSecurityMetrics,
  resetRuntimeSecurityMetrics,
};
