# Security Deployment & Migration Rollback Plan

## 1. Pre-Change Backup
Before rolling out to production (`https://taskboard.whitelabelmedia.in`):
1. Run `deploy/backup-mongodb.sh` and verify the archive + SHA-256 manifest.
2. Tag the prior known-good Git release commit/branch (`git tag pre-zero-trust-release`).

## 2. Backward Compatibility Guarantees
- **Users & Passwords:** `verifyPassword()` supports both `$scrypt$` and legacy `$2a$`/`$2b$` (`bcryptjs`) hashes transparently. Rolling back application code keeps untouched accounts working (note: users whose `passwordHash` upgraded to `$scrypt$` on login can use **Forgot Password** if reverting to code lacking `scrypt` support).
- **Schema Fields:** Added fields on `User` (`securityRole`, `accountStatus`, `mfa`, `lastLoginAt`, etc.) and new collections (`SecurityDocument`, `SecurityAuditLog`, `SecurityIncident`) are additive and do not destructively alter existing `boards`, `lists`, `cards`, `workspaces`, or `users` fields.

## 3. Application Rollback Steps
1. Stop PM2 process (`pm2 stop taskboard-api`), check out prior Git tag/release, rebuild client (`npm --prefix client run build`), and restore prior Nginx config if needed (`nginx -t && systemctl reload nginx`).
2. Restart PM2 (`pm2 restart taskboard-api --update-env`) and verify `GET http://127.0.0.1:5000/api/health`.

## 4. Database & Vault Rollback
- If schema/data rollback is ever required, restore the pre-deployment encrypted backup into staging first (`deploy/restore-verify-mongodb.sh`), inspect record counts, and then apply to primary MongoDB.
- Retain `DATA_ENCRYPTION_KEYS` multi-version env entries when rolling back key rotation so all encrypted envelopes and vault PDFs remain readable.
