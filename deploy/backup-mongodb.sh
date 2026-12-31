#!/usr/bin/env bash
set -euo pipefail

# Encrypted automated MongoDB + Private Document Vault backup with 14-day retention.
# Store MONGO_BACKUP_URI and BACKUP_ENCRYPTION_PASSPHRASE in /etc/taskboard/backup.env (chmod 600).
# Never store the backup passphrase inside the backup destination directory or database.

BACKUP_ENV="/etc/taskboard/backup.env"
BACKUP_DIR="/var/backups/taskboard-encrypted"
VAULT_DIR="/var/www/taskboard/server/storage/private_vault"
RETENTION_DAYS=14
TIMESTAMP="$(date -u +"%Y%m%dT%H%M%SZ")"
RAW_DB_ARCHIVE="${BACKUP_DIR}/taskboard-db-${TIMESTAMP}.archive.gz"
ENC_DB_ARCHIVE="${RAW_DB_ARCHIVE}.enc"
ENC_VAULT_ARCHIVE="${BACKUP_DIR}/taskboard-vault-${TIMESTAMP}.tar.gz.enc"
MANIFEST_FILE="${BACKUP_DIR}/taskboard-${TIMESTAMP}.sha256"

if [[ -f "${BACKUP_ENV}" ]]; then
  # shellcheck disable=SC1090
  source "${BACKUP_ENV}"
fi

if [[ -z "${MONGO_BACKUP_URI:-}" ]]; then
  echo "Error: MONGO_BACKUP_URI is not set. Configure ${BACKUP_ENV}." >&2
  exit 1
fi

if [[ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]]; then
  echo "Error: BACKUP_ENCRYPTION_PASSPHRASE is not set. Encrypted backups are mandatory." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

# 1. Dump and encrypt MongoDB database
mongodump \
  --uri="${MONGO_BACKUP_URI}" \
  --archive="${RAW_DB_ARCHIVE}" \
  --gzip

openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt \
  -in "${RAW_DB_ARCHIVE}" \
  -out "${ENC_DB_ARCHIVE}" \
  -pass env:BACKUP_ENCRYPTION_PASSPHRASE

shred -u "${RAW_DB_ARCHIVE}" 2>/dev/null || rm -f "${RAW_DB_ARCHIVE}"
chmod 600 "${ENC_DB_ARCHIVE}"

# 2. Archive and encrypt private encrypted PDF vault blobs if present
if [[ -d "${VAULT_DIR}" ]]; then
  tar -C "${VAULT_DIR}" -czf - . | \
    openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt \
      -out "${ENC_VAULT_ARCHIVE}" \
      -pass env:BACKUP_ENCRYPTION_PASSPHRASE
  chmod 600 "${ENC_VAULT_ARCHIVE}"
  sha256sum "${ENC_DB_ARCHIVE}" "${ENC_VAULT_ARCHIVE}" > "${MANIFEST_FILE}"
else
  sha256sum "${ENC_DB_ARCHIVE}" > "${MANIFEST_FILE}"
fi

chmod 600 "${MANIFEST_FILE}"

# 3. Retain archives for RETENTION_DAYS
find "${BACKUP_DIR}" -type f \( -name "taskboard-*.enc" -o -name "taskboard-*.sha256" \) -mtime +"${RETENTION_DAYS}" -delete

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Encrypted backup complete: ${ENC_DB_ARCHIVE}"
