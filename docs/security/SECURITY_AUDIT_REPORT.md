# Security Audit Report — TaskBoard (`taskboard.whitelabelmedia.in`)

**Audit Date:** 2026-12-31  
**Target Repository:** `d:\trello_workflow_clone` (`taskboard-server`, `taskboard-client`)  
**Production Domain:** `https://taskboard.whitelabelmedia.in`  

---

## 1. Existing Architecture Inspected
- **Frontend (`client/`):** React 18 SPA bundled with Vite 6, communicating with Express via `axios` (`withCredentials: true`). No JWT tokens are stored in `localStorage`.
- **Backend (`server/`):** Node.js + Express REST API mounted at `/api`, using `helmet`, `cors`, `cookie-parser`, `express-rate-limit`, Passport Google OAuth 2.0, Zod schema validation, and Mongoose 8 ODM.
- **Database:** MongoDB (`MONGO_URI`), storing collections `users`, `workspaces`, `boards`, `lists`, `cards`, `comments`, `activities`, `automationrules`, `automationlogs`, and `notifications`.
- **Deployment (`deploy/`):** Nginx reverse proxy (`deploy/nginx-taskboard.conf`), PM2 process definition (`deploy/ecosystem.config.cjs`), and Bash backup script (`deploy/backup-mongodb.sh`).

---

## 2. Vulnerabilities Identified (Evidence-Based) & Remediation Status

### Critical Findings
1. **C-01: Lack of Application-Level AES-256-GCM Encryption & Key Management (`env.js`, `User.js`)**
   - *Evidence:* No AES-256-GCM service or keyring existed for sensitive metadata/MFA secrets; local `.env` stores Atlas/OAuth/SMTP credentials in plaintext.
   - *Remediation:* Implemented `server/src/security/encryption/` (`keyManagement.js`, `encryptionService.js`, `fieldEncryption.js`, `encryptionRotation.js`), requiring explicit `DATA_ENCRYPTION_KEY`/`DATA_ENCRYPTION_KEYS` in production via `validateEnv()`.
2. **C-02: Missing Origin/Fetch-Metadata CSRF Guard on Cookie-Authenticated Mutations (`app.js`)**
   - *Evidence:* Cookie-authenticated routes relied solely on CORS and `SameSite=Lax`, lacking server-side `Sec-Fetch-Site: cross-site` and state-changing `Origin`/`Referer` enforcement.
   - *Remediation:* Implemented `server/src/security/protection/csrfProtection.js` integrated into `requestValidationPipeline`.
3. **C-03: No Account Status Suspension, Per-Account Lockout, MFA, or Security Role Separation (`User.js`, `authController.js`)**
   - *Evidence:* `User` lacked `accountStatus`, `failedLoginAttempts`, `lockUntil`, `mfa`, and `securityRole`. Compromised accounts could not be suspended instantly, and logins lacked TOTP 2FA or lockout controls.
   - *Remediation:* Extended `User.js`, added `bruteForceProtection.js`, `mfaService.js`, `authMiddleware.js`, and emergency lock/revoke endpoints.

### High-Risk Findings
4. **H-01: Missing Recursive NoSQL Operator & Prototype Pollution Guard (`app.js`, `automationRoutes.js`)**
   - *Evidence:* Untyped sub-objects (`z.record(z.any())` in automation actions/schedules) and nested queries lacked centralized rejection of `$`-prefixed MongoDB operator keys or `__proto__`/`constructor`/`prototype`.
   - *Remediation:* Implemented `injectionProtection.js` scanning `req.body`, `req.query`, and `req.params` after body parsing.
5. **H-02: Absence of Encrypted Private PDF Document Vault, Validation & Quarantine**
   - *Evidence:* `Card.attachments` only handled external links; uploading/storing confidential PDF attachments safely outside web root with encryption, validation, quarantine, integrity hashes, and streaming headers was absent.
   - *Remediation:* Implemented `SecurityDocument.js` + `server/src/security/documents/*` + `/api/security/documents/*` + CardModal UI integration.
6. **H-03: Production Domain, TLS/HSTS, CSP & Header Hardening Gaps (`nginx-taskboard.conf`, `app.js`)**
   - *Evidence:* `deploy/nginx-taskboard.conf` still contained placeholder `yourdomain.com`, port `80` only, and no CSP/HSTS/storage path blocks; `app.js` used default `helmet()`.
   - *Remediation:* Configured `deploy/nginx-taskboard.conf` for `https://taskboard.whitelabelmedia.in` with TLS 1.2/1.3, HSTS, strict CSP, `/storage/` & dotfile blocks, plus `securityHeaders.js`.
7. **H-04: Unaudited Bulk Workspace & Personal Exports (`WorkspaceSettingsPage.jsx`, `userController.js`)**
   - *Evidence:* Workspace exports ran client-side without DLP rate limits or server-side audit entries.
   - *Remediation:* Added `exportProtection.js`, `securityExportLimiter`, `POST /api/security/events/export`, and audit calls in `exportPersonalData` and `WorkspaceSettingsPage.jsx`.
8. **H-05: Missing Centralized Tamper-Evident Security Audit Log & Threat/Incident Detection**
   - *Evidence:* `Activity` only logged board actions and was deleted on `deleteBoard`. Auth failures, `403` denials, injection attempts, and document tampering had no immutable audit trail or risk engine.
   - *Remediation:* Implemented `SecurityAuditLog.js` (append-only + HMAC hash chain), `SecurityIncident.js`, `riskScoring.js`, and `threatDetection.js`.

### Medium-Risk & Low-Risk Findings
9. **M-01: Legacy `bcryptjs` Password Hashing Without Memory-Hard KDF (`authController.js`, `seed.js`)** — Migrated new hashes and login upgrades to Node `scrypt` (`N=32768, r=8, p=1`) while keeping backward compatibility for legacy bcrypt hashes.
10. **M-02: Unencrypted MongoDB Backups & No Restore Test (`deploy/backup-mongodb.sh`)** — Upgraded backup script with AES-256-CBC PBKDF2 encryption for both MongoDB and `private_vault`, plus `deploy/restore-verify-mongodb.sh`.
11. **M-03: Missing Server-Side SSRF IP-Range Utility (`ssrfProtection.js`)** — Added `isSafeExternalUrl` blocking loopback, RFC1918, and cloud metadata IPs (`169.254.169.254`).
12. **L-01: Missing `X-Request-Id` Correlation & Security Telemetry (`securityContext.js`, `securityMetrics.js`)** — Added UUID request correlation IDs and runtime metrics.

---

## 3. Dependency & Operational Notes
- Core security modules (AES-256-GCM, HKDF, `scrypt`, RFC 6238 TOTP MFA, SHA-256 hash chaining, multipart PDF upload parsing) are implemented using built-in Node.js `node:crypto` and `fs`, avoiding un-audited third-party crypto dependencies.
- **Immediate Action Required:** Rotate credentials currently stored in local development `.env` before moving to production (`https://taskboard.whitelabelmedia.in`) and generate dedicated production `DATA_ENCRYPTION_KEY` and `AUDIT_HMAC_SECRET`.
