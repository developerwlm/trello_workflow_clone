export const RETENTION_POLICIES = Object.freeze({
  auditLogsDays: Number(process.env.RETENTION_AUDIT_DAYS) || 365,
  securityIncidentsDays: Number(process.env.RETENTION_INCIDENT_DAYS) || 730,
  softDeletedDocumentsGraceDays: Number(process.env.RETENTION_DELETED_DOCS_DAYS) || 30,
  quarantinedDocumentsDays: Number(process.env.RETENTION_QUARANTINE_DAYS) || 90,
  sessionMaxAgeDays: 7,
  passwordResetTokenMinutes: Number(process.env.PASSWORD_RESET_TTL_MINUTES) || 30,
});

export function isExpiredByDays(dateValue, days) {
  if (!dateValue) return false;
  const ts = new Date(dateValue).getTime();
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts > days * 24 * 60 * 60 * 1000;
}

export default {
  RETENTION_POLICIES,
  isExpiredByDays,
};
