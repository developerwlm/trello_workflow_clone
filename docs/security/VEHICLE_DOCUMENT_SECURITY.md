# Protected Document Vault Security (`SecurityDocument`)

Applies to all sensitive PDFs uploaded to TaskBoard cards (invoices, contracts, compliance documents, attachments).

## Storage Isolation
- Files are never placed in `client/` or any public web directory.
- Encrypted blobs are stored in `DOCUMENT_VAULT_DIR` (default `server/storage/private_vault/`, ignored in `.gitignore` and denied at Nginx via `location ^~ /storage/`).
- Filenames use random server-generated UUIDs (`<uuid>.enc`); storage keys and cryptographic metadata (`storageKey`, `ivHex`, `authTagHex`, `previousVersions`) are marked `select: false` and excluded from API metadata responses.

## Upload Validation & Quarantine Pipeline (`secureUpload.js`, `documentValidation.js`)
1. Authenticates user (`authenticateZeroTrust`), checks `PERMISSIONS.DOCUMENT_UPLOAD` on the board, verifies card-to-board ownership (`assertResourceBelongsToBoard`), and checks workspace storage quota.
2. Sanitizes filename (`path.basename`), rejects `..`, null bytes, non-`.pdf` extensions, and double extensions (e.g. `.pdf.exe`).
3. Enforces max file size (`10 MB` default), MIME type (`application/pdf`), `%PDF-` header signature, `%%EOF` trailer, and PDF object syntax.
4. Scans for active PDF directives (`/JavaScript`, `/JS`, `/Launch`, `/RichMedia`, `/OpenAction`, `/AA`, `/SubmitForm`, `/ImportData`). Any match automatically flags `status: 'quarantined'` and opens a `HIGH` security incident. Clean PDFs enter `pending_verification` until verified by a board owner, workspace admin, or `security_admin`.

## Encryption, Integrity, Versioning & Delivery
- **Encryption:** AES-256-GCM (`purpose: 'documents'`, `aad: doc:<documentId>:v<version>`) using derived HKDF keys.
- **Integrity:** SHA-256 plaintext hash stored on upload and verified alongside the GCM authentication tag before every preview/download. Mismatches abort delivery and raise a `CRITICAL` incident.
- **Versioning:** `POST /api/security/documents/:documentId/replace` preserves previous version keys and metadata in `previousVersions` without overwriting prior files.
- **Headers & Watermark Metadata:** View/download responses send `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store, no-cache, must-revalidate`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; sandbox`, plus `X-Document-Watermark` traceability metadata on previews.
