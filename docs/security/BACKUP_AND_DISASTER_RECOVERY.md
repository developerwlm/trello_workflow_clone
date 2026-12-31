# Backup & Disaster Recovery Plan

## Target Recovery Objectives
- **RPO (Recovery Point Objective):** <= 24 hours (daily automated encrypted snapshots; adjust cron frequency for tighter RPO).
- **RTO (Recovery Time Objective):** <= 60 minutes on standby/VPS host.

## Scope Backed Up (`deploy/backup-mongodb.sh`)
1. MongoDB collections (`users`, `workspaces`, `boards`, `lists`, `cards`, `comments`, `activities`, `automationrules`, `automationlogs`, `notifications`, `securitydocuments`, `securityauditlogs`, `securityincidents`).
2. Encrypted private document vault blobs (`server/storage/private_vault/`).

## Encryption & Key Separation
- Backups are encrypted using `openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt` with `BACKUP_ENCRYPTION_PASSPHRASE` stored strictly in `/etc/taskboard/backup.env` (`chmod 600`) — separated from backup archives and database.
- SHA-256 manifest files (`taskboard-<timestamp>.sha256`) accompany each archive batch.
- Keep separate offline recovery copies of `DATA_ENCRYPTION_KEY`, `AUDIT_HMAC_SECRET`, and `BACKUP_ENCRYPTION_PASSPHRASE`.

## Automated Restore Verification (`deploy/restore-verify-mongodb.sh`)
1. Run monthly or pre-release against an isolated staging database (`taskboard_restore_verify`):
   ```bash
   export BACKUP_ENCRYPTION_PASSPHRASE="..."
   ./deploy/restore-verify-mongodb.sh /var/backups/taskboard-encrypted/taskboard-db-<ts>.archive.gz.enc /var/backups/taskboard-encrypted/taskboard-<ts>.sha256
   ```
2. Verify checksum validation, decryption, `mongorestore` completion, and document decryption spot-check before signing off recovery readiness.
