# Incident Response Plan

## 1. Risk Scoring & Automated Triage (`riskScoring.js`, `threatDetection.js`)
- **LOW (0–24):** Normal audit logging (`SecurityAuditLog`).
- **MEDIUM (25–49):** Enhanced monitoring and risk-flagged audit record (e.g. privilege change, repeated auth mismatch).
- **HIGH (50–74):** Opens `SecurityIncident` (`open`), emits alert, enforces temporary controls where defined (e.g. PDF quarantine, account temporary lockout after 5 failures).
- **CRITICAL (75–100):** Immediate alert + `CRITICAL` `SecurityIncident` (e.g. PDF SHA-256 integrity mismatch, combined injection + escalation signals).
- Single weak signals never auto-lock employees.

## 2. Containment & Investigation Workflow (`/security` Console)
1. **Review Incident:** Open **Security Console → Incidents** and inspect `signals`, `ipMasked`, `affectedResource`, and `affectedUserId`.
2. **Verify Integrity:** Run `Verify Hash Chain` under **Audit Logs** and `Verify SHA-256` on affected documents under **PDF Vault**.
3. **Contain:** Use **Employees** emergency controls (`Suspend` account, `Revoke Sessions`) or **Quarantine** affected documents. Transition incident to `investigating` -> `contained`.
4. **Eradicate & Recover:** Reset credentials, rotate encryption keys (`ENCRYPTION_AND_KEY_MANAGEMENT.md`), restore uncorrupted data via `deploy/restore-verify-mongodb.sh`, and resolve incident with full notes (`resolved` / `false_positive`).
