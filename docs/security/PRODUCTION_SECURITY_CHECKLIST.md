# Production Security Checklist — `https://taskboard.whitelabelmedia.in`

## Cloudflare Edge Configuration
- [ ] DNS proxied cleanly for `taskboard.whitelabelmedia.in`.
- [ ] SSL/TLS encryption mode set to **Full (strict)** with valid origin certificate / Let's Encrypt fullchain.
- [ ] **Always Use HTTPS**, Minimum TLS **1.2**, Automatic HTTPS Rewrites enabled.
- [ ] Cloudflare WAF Managed Rules & DDoS Protection enabled.
- [ ] Edge Rate Limiting enabled on `/api/auth/login`, `/api/auth/forgot-password`, `/api/security/*`.
- [ ] Server origin firewall (UFW) allows ports `80/443` only from Cloudflare IPs (or restricted admin SSH via key-only auth), blocks `5000` and `27017` publicly.

## Application & Secrets
- [ ] `NODE_ENV=production` in server environment.
- [ ] Rotate any secrets previously used during development (MongoDB Atlas user password, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, Google OAuth secret, SMTP app password).
- [ ] Configure dedicated 64-hex `DATA_ENCRYPTION_KEY` (or `DATA_ENCRYPTION_KEYS`) and `AUDIT_HMAC_SECRET`.
- [ ] Set `CLIENT_URL=https://taskboard.whitelabelmedia.in`, `PUBLIC_APP_URL=https://taskboard.whitelabelmedia.in`, and `GOOGLE_CALLBACK_URL=https://taskboard.whitelabelmedia.in/api/auth/google/callback`.
- [ ] Promote designated security administrator: `node src/utils/promoteSecurityAdmin.js <email>` and enroll TOTP MFA.

## Nginx, PM2 & Backups
- [ ] Deploy `deploy/nginx-taskboard.conf`, run `nginx -t && systemctl reload nginx`.
- [ ] Start Express bound strictly to `127.0.0.1:5000` under PM2 (`deploy/ecosystem.config.cjs`).
- [ ] Configure `/etc/taskboard/backup.env` (`chmod 600`) with `MONGO_BACKUP_URI` and `BACKUP_ENCRYPTION_PASSPHRASE` and schedule `deploy/backup-mongodb.sh`.
- [ ] Test staging restore with `deploy/restore-verify-mongodb.sh`.
