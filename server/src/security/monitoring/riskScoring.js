import securityConfig from '../policies/securityConfiguration.js';

const SIGNAL_WEIGHTS = Object.freeze({
  FAILED_LOGIN_REPEATED: 20,
  LOCKED_ACCOUNT_ATTEMPT: 30,
  AUTH_DENIED_ACCESS: 18,
  CROSS_WORKSPACE_OR_BOARD_IDOR: 35,
  NOSQL_INJECTION_ATTEMPT: 45,
  CSRF_ORIGIN_MISMATCH: 35,
  EXCESSIVE_DOCUMENT_DOWNLOADS: 30,
  SUSPICIOUS_PDF_PAYLOAD: 45,
  QUARANTINED_DOC_ACCESS: 30,
  BULK_EXPORT_SURGE: 28,
  PRIVILEGE_CHANGE: 15,
  DOCUMENT_INTEGRITY_FAILURE: 60,
  RATE_LIMIT_EXCEEDED: 20,
});

export function classifyRiskLevel(score) {
  if (score >= securityConfig.riskThresholds.criticalMin) return 'CRITICAL';
  if (score >= securityConfig.riskThresholds.mediumMax + 1) return 'HIGH';
  if (score >= securityConfig.riskThresholds.lowMax + 1) return 'MEDIUM';
  return 'LOW';
}

export function calculateRiskScore({ signals = [], recentFailureCount = 0 } = {}) {
  const uniqueSignals = Array.from(new Set(signals.filter(Boolean)));
  let score = 0;
  const explained = [];

  for (const sig of uniqueSignals) {
    const weight = SIGNAL_WEIGHTS[sig] ?? 10;
    score += weight;
    explained.push(`${sig} (+${weight})`);
  }

  if (recentFailureCount >= 3) {
    const burstWeight = Math.min(30, recentFailureCount * 5);
    score += burstWeight;
    explained.push(`RECENT_FAILURE_BURST_${recentFailureCount} (+${burstWeight})`);
  }

  const clamped = Math.min(100, Math.max(0, score));
  return {
    score: clamped,
    level: classifyRiskLevel(clamped),
    explainedSignals: explained,
  };
}

export default {
  SIGNAL_WEIGHTS,
  classifyRiskLevel,
  calculateRiskScore,
};
