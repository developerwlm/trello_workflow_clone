#!/usr/bin/env bash
set -euo pipefail

# Staging restore verification script for encrypted TaskBoard backups.
# Usage: BACKUP_ENCRYPTION_PASSPHRASE=... STAGING_MONGO_URI=mongodb://127.0.0.1:27017/taskboard_restore_verify ./restore-verify-mongodb.sh /var/backups/taskboard-encrypted/taskboard-db-YYYYMMDDTHHMMSSZ.archive.gz.enc

ENC_ARCHIVE="${1:-}"
MANIFEST_FILE="${2:-}"
STAGING_URI="${STAGING_MONGO_URI:-mongodb://127.0.0.1:27017/taskboard_restore_verify}"

if [[ -z "${ENC_ARCHIVE}" || ! -f "${ENC_ARCHIVE}" ]]; then
  echo "Usage: $0 <encrypted-db-archive.enc> [manifest.sha256]" >&2
  exit 1
fi

if [[ -z "${BACKUP_ENCRYPTION_PASSPHRASE:-}" ]]; then
  echo "Error: BACKUP_ENCRYPTION_PASSPHRASE must be exported." >&2
  exit 1
fi

if [[ -n "${MANIFEST_FILE}" && -f "${MANIFEST_FILE}" ]]; then
  sha256sum -c "${MANIFEST_FILE}"
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT
DECRYPTED_ARCHIVE="${TMP_DIR}/restored.archive.gz"

openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -in "${ENC_ARCHIVE}" \
  -out "${DECRYPTED_ARCHIVE}" \
  -pass env:BACKUP_ENCRYPTION_PASSPHRASE

mongorestore \
  --uri="${STAGING_URI}" \
  --archive="${DECRYPTED_ARCHIVE}" \
  --gzip \
  --drop

echo "[$(date -u +"%Y-%m-%dT%H:%M:%SZ")] Staging restore verification succeeded against ${STAGING_URI}"
