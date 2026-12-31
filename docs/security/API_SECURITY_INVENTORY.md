# API Security Inventory

All `/api/*` endpoints pass through `attachSecurityContext`, Helmet security headers, strict CORS allowlisting, `csrfProtection`, `injectionProtection` (blocking `$`-operators & `__proto__`), and `apiLimiter`.

| Route Group | Auth | Authorization / Resource Check | Rate Limiter | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | - | Exempt | DB `readyState` status (`200`/`503`) |
| `GET /api/auth/session`, `/providers` | Public | - | Exempt | Non-401 bootstrap |
| `POST /api/auth/register`, `/login` | Public | Lockout + `scrypt` + MFA check | `authLimiter` (30/15m) | Audit logged |
| `POST /api/auth/forgot-password`, `/reset-password` | Public | SHA-256 token + `tokenVersion++` | `passwordResetLimiter` (10/15m) | Single-use reset |
| `POST /api/auth/refresh`, `/logout` | Cookie | Reuse detection revokes all sessions | `apiLimiter` | HttpOnly cookies |
| `POST /api/security/mfa/login-verify` | MFA Challenge JWT | Account lockout + TOTP/recovery | `securityMfaLimiter` (15/15m) | Short 5m challenge |
| `POST /api/security/mfa/setup`, `/verify`, `/disable` | `authenticateZeroTrust` | Self user only | `securityMfaLimiter` | Encrypted TOTP secret |
| `POST /api/security/events/export` | `authenticateZeroTrust` | `verifyWorkspaceAccess` + `WORKSPACE_EXPORT` | `securityExportLimiter` (10/15m) | DLP audit + surge check |
| `POST /api/security/documents/upload` | `authenticateZeroTrust` | `DOCUMENT_UPLOAD` + board/card ownership | `securityDocumentUploadLimiter` (30/15m) | Validates `%PDF-`, scans `/JavaScript`, AES-256-GCM |
| `GET /api/security/documents` | `authenticateZeroTrust` | `DOCUMENT_VIEW` + accessPolicy filter | `apiLimiter` | Returns `toSafeMetadata()` only |
| `GET /api/security/documents/:id/view`, `/download` | `authenticateZeroTrust` | Verified status + policy + SHA-256 verify | `securityDocumentAccessLimiter` (60/15m) | `no-store`, `frame-ancestors 'none'` |
| `POST /api/security/documents/:id/verify`, `/quarantine`, `/verify-integrity`, `/replace` | `authenticateZeroTrust` | `DOCUMENT_VERIFY` / `DOCUMENT_REPLACE` | `apiLimiter` / upload limiter | Version history preserved |
| `DELETE /api/security/documents/:id` | `authenticateZeroTrust` | `DOCUMENT_DELETE` (`board_owner` / `security_admin`) | `apiLimiter` | Shreds vault ciphertext |
| `/api/security/overview`, `/audit-logs*`, `/incidents*`, `/employees`, `/emergency/*`, `/keys/*`, `/users/*` | `authenticateZeroTrust` | `requireSecurityAdmin` | `apiLimiter` / export limiter | Security Admin Console only |
| `/api/boards*`, `/api/lists*`, `/api/cards*`, `/api/comments*`, `/api/automations*` | `authenticateZeroTrust` | Board membership (`member`/`owner`) + IDOR check | `apiLimiter` | Audited cascades on delete |
| `/api/workspaces*` | `authenticateZeroTrust` | Workspace membership (`normal`/`admin`) | `apiLimiter` | Domain, creation, deletion & guest restrictions |
| `/api/users/me/*`, `/api/notifications*` | `authenticateZeroTrust` | Authenticated self recipient only | `apiLimiter` | Export audited via DLP |
