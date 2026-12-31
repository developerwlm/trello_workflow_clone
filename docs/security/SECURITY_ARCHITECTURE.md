# Security Architecture — TaskBoard (`https://taskboard.whitelabelmedia.in`)

## High-Level Zero-Trust Gateway Flow

```text
Internet
   |
Cloudflare Security Edge (HTTPS Full Strict / WAF / DDoS / Bot Protection)
   |
Nginx Reverse Proxy (taskboard.whitelabelmedia.in:443 -> TLS 1.2/1.3, HSTS, CSP, /storage/ blocked)
   |
Express Gateway (127.0.0.1:5000)
   |-- attachSecurityContext (Request ID, CF-Connecting-IP / XFF masked extraction)
   |-- buildSecurityHeadersMiddleware + extraSecurityHeaders (Helmet CSP, HSTS, X-Frame-Options)
   |-- corsOptions (Allowlisted origins: https://taskboard.whitelabelmedia.in + env origins)
   |-- express.json (100kb) + cookieParser
   |-- requestValidationPipeline (csrfProtection + injectionProtection)
   |-- apiLimiter (and endpoint-specific rate limiters)
   |
Authentication & Authorization Layer
   |-- authenticateZeroTrust (JWT HttpOnly cookie, accountStatus, tokenVersion, sessionId)
   |-- permissionEngine + rolePolicy + workspaceAccess + boardAccess + documentAccess
   |
Protection Services & Storage
   |-- encryptionService + keyManagement (AES-256-GCM + HKDF versioned keys)
   |-- private_vault (Encrypted PDF storage outside web root)
   |-- MongoDB (Least-privilege DB credentials, TLS)
   |
Observability & Response
   |-- threatDetection + riskScoring (LOW / MEDIUM / HIGH / CRITICAL)
   |-- SecurityAuditLog (Append-only HMAC-SHA256 hash chain)
   |-- SecurityIncident + emergencyActions (Lock, Unlock, Revoke Sessions)
```

## Module Map (`server/src/security/`)
- `gateway/`: `securityGateway.js`, `securityContext.js`, `securityHeaders.js`, `requestValidation.js`, `securityPolicies.js`
- `authentication/`: `authMiddleware.js`, `tokenValidation.js`, `sessionManager.js`, `mfaService.js`, `passwordSecurity.js`
- `authorization/`: `permissionEngine.js`, `rolePolicy.js`, `workspaceAccess.js`, `boardAccess.js`, `documentAccess.js`
- `encryption/`: `encryptionService.js`, `keyManagement.js`, `fieldEncryption.js`, `encryptionRotation.js`, `dataMasking.js`
- `documents/`: `secureUpload.js`, `documentValidation.js`, `documentStorage.js`, `documentEncryption.js`, `documentStreaming.js`, `documentAccess.js`, `documentIntegrity.js`, `documentQuarantine.js`, `documentVersioning.js`
- `protection/`: `rateLimiter.js`, `bruteForceProtection.js`, `injectionProtection.js`, `csrfProtection.js`, `xssProtection.js`, `idorProtection.js`, `ssrfProtection.js`, `exportProtection.js`
- `monitoring/`: `threatDetection.js`, `riskScoring.js`, `suspiciousActivity.js`, `securityAlerts.js`, `securityMetrics.js`
- `audit/`: `auditLogger.js`, `auditIntegrity.js`, `accessHistory.js`
- `incident/`: `incidentDetection.js`, `incidentManager.js`, `emergencyActions.js`
- `policies/`: `securityConfiguration.js`, `customerDataPolicy.js`, `documentPolicy.js`, `retentionPolicy.js`
