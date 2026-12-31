#!/usr/bin/env bash
set -euo pipefail

# Automated MongoDB backup script with 14-day retention.
# Store MONGO_BACKUP_URI in /etc/taskboard/backup.env (chmod 600) to avoid secrets in crontab.
# Example /etc/taskboard/backup.env:
#   MONGO_BACKUP_URI="mongodb://taskboard:STRONG_APP_PASSWORD@127.0.0.1:27017/taskboard?authSource=taskboard"

BACKUP_ENV="/etc/taskboard/backup.env"
BACKUP_DIR="/var/backups/taskboard-mongodb"
RETENTION_DAYS=14
TIMESTAMP="$(date -u +"%Y%m%dT%H%M%SZ")"
TARGET_ARCHIVE="${BACKUP_DIR}/taskboard-${TIMESTAMP}.archive.gz"

if [[ -f "${BACKUP_ENV}" ]]; then
  # shellcheck disable=SC1090
  source "${BACKUP_ENV}"
fi

if [[ -z "${MONGO_BACKUP_URI:-}" ]]; then
  echo "Error: MONGO_BACKUP_URI is not set. Configure ${BACKUP_ENV}." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

mongodump \
  --uri="${MONGO_BACKUP_URI}" \
  --archive="${TARGET_ARCHIVE}" \
  --gzip

chmod 600 "${TARGET_ARCHIVE}"

# Remove archives older than RETENTION_DAYS
find "${BACKUP_DIR}" -type f -name "taskboard-*.archive.gz" -mtime +"${RETENTION_DAYS}" -delete

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Backup complete: ${TARGET_ARCHIVE}"
