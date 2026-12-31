# User & Workspace Data Protection Policy

## Scope
Protects user identities, credentials, MFA secrets, active workspace/board records, card details, and exported spreadsheets/archives inside TaskBoard (`https://taskboard.whitelabelmedia.in`).

## Controls Implemented
1. **Encryption in Transit:** TLS 1.2/1.3 + HSTS enforced at Cloudflare & Nginx for `taskboard.whitelabelmedia.in`; `HttpOnly` + `Secure` (prod) + `SameSite=Lax` cookies (`tb_access_token`, `tb_refresh_token`).
2. **Application-Level Field Encryption:** Highly sensitive secrets (`User.mfa.secretEncrypted`) are encrypted with AES-256-GCM (`enc:v1:<keyVersion>:...`) bound with user-specific AAD (`mfa:<userId>`).
3. **Credential Protection:** Passwords use `scrypt` (`N=32768, r=8, p=1`); reset tokens and refresh tokens are stored strictly as SHA-256 hashes (`select: false`, stripped in `toJSON()` and `toSafeObject()`).
4. **Data Masking & Safe Logging:**
   - `dataMasking.js` provides `maskEmail`, `maskMobile`, `maskIdentifier`, `maskIpAddress`, and `redactSensitiveObject`.
   - Security audit records and employee directory views store and render masked emails (`ma*****@domain.com`) and masked IPs (`203.0.x.x`), never raw secrets or passwords.
5. **Data Loss Prevention (DLP):**
   - Workspace Excel exports (`.xlsx`) are built via `client/src/utils/xlsxExport.js` and audited via `POST /api/security/events/export` (`securityExportLimiter`, `PERMISSIONS.WORKSPACE_EXPORT`, and surge detection in `exportProtection.js`).
   - Personal JSON exports (`GET /api/users/me/export`) trigger `authorizeAndAuditExport`.
6. **Retention (`retentionPolicy.js`):** Configurable retention windows (`auditLogsDays: 365`, `securityIncidentsDays: 730`, `softDeletedDocumentsGraceDays: 30`, `quarantinedDocumentsDays: 90`).
