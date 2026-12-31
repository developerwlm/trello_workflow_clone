# Encryption & Key Management

## Cryptographic Algorithms
- **Field & Document Encryption:** `AES-256-GCM` (`node:crypto`) with 96-bit random IV (`crypto.randomBytes(12)`) per operation, 128-bit authentication tag, and context-bound AAD (`mfa:<userId>`, `doc:<documentId>:v<version>`).
- **Key Derivation:** HKDF-SHA256 (`crypto.hkdfSync`) derives domain-separated 256-bit subkeys from master key versions (`purpose:fields`, `purpose:documents`, `purpose:audit`, `purpose:blind-index`).
- **Password Hashing:** `scrypt` (`N=32768, r=8, p=1, keylen=64`) with 16-byte random salt and `crypto.timingSafeEqual`.

## Key Separation Rules
- Encryption keys live strictly in environment variables (`DATA_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEYS`, `AUDIT_HMAC_SECRET`) outside source code, Git repositories, frontend bundles, and MongoDB documents.
- `validateEnv()` fails startup in `NODE_ENV=production` if `DATA_ENCRYPTION_KEY` / `DATA_ENCRYPTION_KEYS` is absent.

## Key Rotation Procedure (`encryptionRotation.js`)
1. Generate a new 32-byte hex key: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. Add it alongside the old key: `DATA_ENCRYPTION_KEYS=v1:<old_hex>,v2:<new_hex>` and keep `ACTIVE_ENCRYPTION_KEY_VERSION=v1` temporarily during deploy.
3. Run dry-run verification via `POST /api/security/keys/rotate` (`{ "dryRun": true, "targetKeyVersion": "v2" }`).
4. Set `ACTIVE_ENCRYPTION_KEY_VERSION=v2`, restart Express, and run `{ "dryRun": false, "targetKeyVersion": "v2" }` (verifies decryption -> re-encryption -> round-trip verification per record).
5. Retain `v1` in `DATA_ENCRYPTION_KEYS` until all encrypted field envelopes and document vault versions have been rotated.

## Key Backup & Recovery Risks
- Self-managed environment keys require storing backup copies in an offline/separate secret manager (never alongside MongoDB backups). Loss of all encryption keys renders encrypted MFA secrets and private vault PDFs permanently unrecoverable.
