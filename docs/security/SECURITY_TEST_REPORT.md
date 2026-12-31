# Security Test Report — TaskBoard (`taskboard.whitelabelmedia.in`)

## Test Suite Implemented
**Location:** `server/tests/securityGateway.test.js` (isolated database `taskboard_security_gateway_test` and isolated OS temp vault directory).

### Covered Verification Scenarios
1. **Authentication & Password Migration:** `scrypt` password hashing on registration, transparent legacy `bcryptjs` migration on login, 5-failure account lockout (`423`) with incident creation, and `tokenVersion` session revocation.
2. **TOTP MFA Lifecycle:** Encrypted secret enrollment, 6-digit TOTP verification, MFA login challenge (`mfaRequired: true`), single-use backup recovery code verification, and MFA disable flow.
3. **API Gateway Protections:** NoSQL `$`-operator injection (`body` and `query`) rejection (`400`), CSRF `Origin` and `Sec-Fetch-Site: cross-site` blocking (`403`), non-admin denial (`403`) on `/api/security/*`, SSRF private-IP rejection, and `https://taskboard.whitelabelmedia.in` allowlist check.
4. **Encryption & Key Rotation:** AES-256-GCM AAD binding verification, wrong-AAD failure, `v1` -> `v2` safe envelope re-encryption, and email/IP masking.
5. **Private PDF Document Vault:** Rejection of `.pdf.exe` double extensions and invalid signatures, automatic quarantine on `/JavaScript` PDF payloads, `pending_verification` `423` block until owner approval, member vs owner authorization, strict security headers + `X-Document-Watermark`, version history preservation, IDOR rejection (`403`), and SHA-256 tamper detection (`422` + `CRITICAL` incident).
6. **Audit Hash Chain & Admin Controls:** Append-only hash-chain verification (`verifyAuditLogChain()`), tampering detection upon simulated DB modification, DLP export audit logging, and emergency account suspension.

## Execution Status
- **Important Notice:** Automated tests and `vite build` were **not executed in this session** after the workspace folder was renamed from `d:\trello_workflow _clone` to `d:\trello_workflow_clone` because the terminal session working directory remained bound to the old path.
- Run verification directly in `d:\trello_workflow_clone`:
  ```powershell
  npm --prefix server test
  npm --prefix client run build
  ```
