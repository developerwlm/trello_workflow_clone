# TaskBoard — Production-Ready MERN Trello Clone

TaskBoard is a full-stack Trello-inspired project management application built with the **MERN stack** (MongoDB, Express, React + Vite, Node.js). It implements Trello light-mode geometry and interactions, horizontal list and cross-list card drag-and-drop, role-based board authorization, a WAI-ARIA two-column card detail modal, live filtering, notifications, and a board automation rules engine with execution logs.

---

## Tech Stack

- **Frontend:** React 18 (Vite), React Router, Axios (`withCredentials: true` + deduplicated `401` refresh-token retry queue), `@hello-pangea/dnd`, Lucide icons, CSS Modules + Trello light-mode CSS tokens.
- **Backend:** Node.js, Express, Mongoose, Zod validation, `bcryptjs`, `jsonwebtoken` (`httpOnly` access + rotating refresh cookies), Passport Google OAuth 2.0 (with automatic verified email linking), Nodemailer, `helmet`, `cors`, `express-rate-limit`.
- **Database:** MongoDB Community Edition (`127.0.0.1`, authorization enabled in production).

---

## Folder Structure

```text
taskboard/
├── .env.example
├── README.md
├── deploy/
│   ├── backup-mongodb.sh       # Automated daily mongodump + 14-day retention
│   ├── ecosystem.config.cjs    # PM2 config for taskboard-api on 127.0.0.1:5000
│   └── nginx-taskboard.conf    # Nginx SPA + /api reverse proxy configuration
├── client/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── api/                # Axios client + refresh interceptor, resource API modules
│       ├── components/         # Navbar, Sidebar, BoardTile, ListColumn, CardItem, CardModal, Popovers, AutomationModal
│       ├── context/            # AuthContext, NotificationContext, ToastContext
│       ├── hooks/              # useAuth, useBoardFilters, useFocusTrap
│       ├── pages/              # Login, Register, ForgotPassword, ResetPassword, Dashboard, BoardView
│       ├── styles/             # tokens.css (Trello light palette & geometry), global.css
│       └── utils/              # boardThemes, cardHelpers
└── server/
    ├── package.json
    ├── tests/                  # Node test runner + Supertest integration suites
    └── src/
        ├── config/             # env.js, db.js, cors.js, passport.js
        ├── controllers/        # auth, board, list, card, comment, automation, notification controllers
        ├── middleware/         # auth.js, boardMember.js, validate.js, rateLimit.js, errorHandler.js
        ├── models/             # User, Board, List, Card, Comment, Activity, AutomationRule, AutomationLog, Notification
        ├── routes/             # auth, boards, lists, cards, comments, automations, notifications
        └── utils/              # tokens.js, email.js, position.js, automationRunner.js, notificationService.js, seed.js
```

---

## Local Development Setup

### Prerequisites
- **Node.js** LTS (`v20+`) and `npm`
- **MongoDB** Community Edition running locally on `127.0.0.1:27017`

### 1. Configure Environment Variables
```bash
cp .env.example .env
```
Edit `.env` and generate strong secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```
Leave `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` blank locally if you are only testing email/password auth, and leave `SMTP_HOST` blank locally to print password reset links directly in the server console.

### 2. Install Dependencies
```bash
npm --prefix server install
npm --prefix client install
```

### 3. Seed Demo Data (Optional)
Seeds 3 demo accounts, the `"General Business CRM – Development"` board with 9 workflow lists (`Project Requirements` → `On Hold`), sample cards, comments, activities, and an enabled `"New To Do Card Automation"` rule:
```bash
npm --prefix server run seed
```
Seeded demo credentials (password for all: `Password123!`):
- **Owner:** `mathesh@taskboard.dev`
- **Member:** `priya@taskboard.dev`
- **Member:** `alex@taskboard.dev`

### 4. Run Dev Servers
Start the API server (`http://localhost:5000`) and Vite client (`http://localhost:5173`):
```bash
npm --prefix server run dev
npm --prefix client run dev
```

### 5. Run Automated Tests & Production Build
```bash
npm --prefix server test
npm --prefix client run build
```

---

## REST API & Authorization Overview

All `/api/*` endpoints validate inputs with Zod and return `{ success: false, message, errors }` on failure:

- **Auth (`/api/auth/*`):** `register`, `login`, `refresh` (rotating `httpOnly` cookie + reuse detection), `logout`, `me`, `providers`, `google`, `google/callback` (automatic verified-email account linking), `forgot-password`, `reset-password` (SHA-256 single-use token + session revocation).
- **Boards (`/api/boards/*`):** CRUD, star toggle, member invites, owner-only role updates/removals/board deletion, label title syncing, and board activities.
- **Lists (`/api/lists/*`):** Create, rename, collapse/expand, archive/restore, and `1000`-step midpoint reordering (`PATCH /api/lists/:id/reorder`) with automatic rebalancing when gap `< 0.001`.
- **Cards (`/api/cards/*`):** Create (triggers `card_created_in_list` automations), update, intra-list/cross-list midpoint move (triggers `card_moved_to_list` automations and `Activity`), checklists with live progress, `http`/`https`-validated link attachments, and comments (`/api/cards/:id/comments`, `/api/comments/:id`).
- **Automations (`/api/automations/*`, `/api/boards/:boardId/automations`):** Manage board rules and inspect execution logs (`AutomationLog`).
- **Notifications (`/api/notifications/*`):** Assignment, automation, `due_soon`, and `overdue` alerts with unread filtering and mark-read actions.

---

## Ubuntu VPS Production Deployment Guide (Ubuntu 22.04 / 24.04 LTS)

Replace `deploy`, `yourdomain.com`, and placeholder passwords with your actual values.

### 1. Create Non-Root `sudo` User & Harden SSH
Log in as `root` on your fresh VPS, create a deploy user, and copy your SSH public key:
```bash
adduser deploy
usermod -aG sudo deploy

mkdir -p /home/deploy/.ssh
cp /root/.ssh/authorized_keys /home/deploy/.ssh/authorized_keys
chown -R deploy:deploy /home/deploy/.ssh
chmod 700 /home/deploy/.ssh
chmod 600 /home/deploy/.ssh/authorized_keys
```
Harden SSH so password logins and root logins are disabled:
```bash
cat <<'EOF' | sudo tee /etc/ssh/sshd_config.d/99-hardening.conf
PermitRootLogin no
PasswordAuthentication no
PubkeyAuthentication yes
ChallengeResponseAuthentication no
EOF

sudo sshd -t && sudo systemctl reload ssh
```
Open a **second terminal** and confirm `ssh deploy@YOUR_SERVER_IP` works before closing your root session.

### 2. Configure UFW Firewall (Allow Only `22`, `80`, `443`)
```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable
sudo ufw status verbose
```
Port `27017` (MongoDB) and `5000` (Express) remain blocked from external traffic.

### 3. Install Node.js LTS & PM2
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git build-essential
node -v
npm -v

sudo npm install -g pm2
```

### 4. Install & Secure MongoDB Community Edition
Install MongoDB 8.0 from the official MongoDB Ubuntu repository (adjust `noble` to `jammy` on Ubuntu 22.04):
```bash
sudo apt-get install -y gnupg curl
curl -fsSL https://www.mongodb.org/static/pgp/server-8.0.asc | \
  sudo gpg -o /usr/share/keyrings/mongodb-server-8.0.gpg --dearmor

echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server-8.0.gpg ] https://repo.mongodb.org/apt/ubuntu $(lsb_release -cs)/mongodb-org/8.0 multiverse" | \
  sudo tee /etc/apt/sources.list.d/mongodb-org-8.0.list

sudo apt-get update
sudo apt-get install -y mongodb-org
sudo systemctl enable --now mongod
```
Create the `admin` user and a least-privilege `taskboard` user restricted to the `taskboard` database:
```bash
mongosh <<'EOF'
use admin
db.createUser({
  user: "mongoAdmin",
  pwd: "CHANGE_ME_STRONG_ADMIN_PASSWORD",
  roles: [ { role: "userAdminAnyDatabase", db: "admin" }, "readWriteAnyDatabase" ]
})

use taskboard
db.createUser({
  user: "taskboard",
  pwd: "CHANGE_ME_STRONG_APP_PASSWORD",
  roles: [ { role: "readWrite", db: "taskboard" } ]
})
EOF
```
Verify `/etc/mongod.conf` binds strictly to `127.0.0.1` and enable authorization:
```bash
sudo sed -i 's/bindIp:.*/bindIp: 127.0.0.1/' /etc/mongod.conf
```
Ensure `/etc/mongod.conf` contains:
```yaml
net:
  port: 27017
  bindIp: 127.0.0.1

security:
  authorization: enabled
```
Restart MongoDB and verify it listens only on loopback (`127.0.0.1:27017`):
```bash
sudo systemctl restart mongod
ss -tlnp | grep 27017
```

### 5. Deploy Application, Configure `.env`, and Run Under PM2
```bash
sudo mkdir -p /var/www/taskboard /var/log/taskboard
sudo chown -R deploy:deploy /var/www/taskboard /var/log/taskboard

cd /var/www/taskboard
git clone <YOUR_REPO_URL> .

cp .env.example .env
chmod 600 .env
```
Configure `/var/www/taskboard/.env` for production:
```env
NODE_ENV=production
PORT=5000
MONGO_URI=mongodb://taskboard:CHANGE_ME_STRONG_APP_PASSWORD@127.0.0.1:27017/taskboard?authSource=taskboard
JWT_ACCESS_SECRET=<96-char-random-hex>
JWT_REFRESH_SECRET=<96-char-random-hex>
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
DATA_ENCRYPTION_KEY=<64-char-random-hex>
ACTIVE_ENCRYPTION_KEY_VERSION=v1
AUDIT_HMAC_SECRET=<64-char-random-hex>
CLIENT_URL=https://taskboard.whitelabelmedia.in
PUBLIC_APP_URL=https://taskboard.whitelabelmedia.in
GOOGLE_CLIENT_ID=<your-google-client-id>
GOOGLE_CLIENT_SECRET=<your-google-client-secret>
GOOGLE_CALLBACK_URL=https://taskboard.whitelabelmedia.in/api/auth/google/callback
SMTP_HOST=smtp.yourprovider.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<smtp-user>
SMTP_PASS=<smtp-password>
SMTP_FROM=TaskBoard <no-reply@taskboard.whitelabelmedia.in>
VITE_API_URL=/api
```
Install production dependencies and start Express under PM2 (`127.0.0.1:5000`):
```bash
cd /var/www/taskboard/server
npm ci --omit=dev

pm2 start /var/www/taskboard/deploy/ecosystem.config.cjs --env production
pm2 save
pm2 startup systemd -u deploy --hp /home/deploy
# Run the sudo command printed by `pm2 startup`
```
Verify Express responds locally:
```bash
curl -s http://127.0.0.1:5000/api/health
```

### 6. Build React Frontend & Provision TLS Certificate
Ensure DNS (`A` record / Cloudflare proxy) points `taskboard.whitelabelmedia.in` to your VPS, then build the frontend and provision Let's Encrypt TLS certificates (or place your Cloudflare Origin Certificate at the paths in [deploy/nginx-taskboard.conf](deploy/nginx-taskboard.conf)):
```bash
cd /var/www/taskboard/client
npm ci
npm run build

sudo apt-get install -y nginx certbot python3-certbot-nginx
sudo certbot certonly --standalone -d taskboard.whitelabelmedia.in
# Or if Nginx is already running HTTP on port 80:
# sudo certbot certonly --nginx -d taskboard.whitelabelmedia.in
```

### 7. Enable Option 1 Same-Origin Nginx (`taskboard.whitelabelmedia.in`)
[deploy/nginx-taskboard.conf](deploy/nginx-taskboard.conf) is preconfigured for `https://taskboard.whitelabelmedia.in` (serving `client/dist/` at `/` and reverse-proxying `/api/` to `127.0.0.1:5000`, while blocking `/storage/` and dotfiles):
```bash
sudo cp /var/www/taskboard/deploy/nginx-taskboard.conf /etc/nginx/sites-available/taskboard
sudo ln -sf /etc/nginx/sites-available/taskboard /etc/nginx/sites-enabled/taskboard
sudo rm -f /etc/nginx/sites-enabled/default

sudo nginx -t && sudo systemctl reload nginx
sudo certbot renew --dry-run
```

### 8. Configure Production Google Cloud OAuth
In **Google Cloud Console → APIs & Services → Credentials → OAuth 2.0 Client ID**:
- **Authorized JavaScript origins:**
  - `https://taskboard.whitelabelmedia.in`
- **Authorized redirect URIs:**
  - `https://taskboard.whitelabelmedia.in/api/auth/google/callback`

Restart PM2 after updating `.env` if you added credentials after initial boot:
```bash
pm2 restart taskboard-api --update-env
```

### 9. Automated Daily Encrypted Backup Cron (14-Day Retention)
```bash
sudo mkdir -p /etc/taskboard /var/backups/taskboard-encrypted
sudo chmod 700 /etc/taskboard /var/backups/taskboard-encrypted

cat <<'EOF' | sudo tee /etc/taskboard/backup.env
MONGO_BACKUP_URI="mongodb://taskboard:CHANGE_ME_STRONG_APP_PASSWORD@127.0.0.1:27017/taskboard?authSource=taskboard"
BACKUP_ENCRYPTION_PASSPHRASE="CHANGE_ME_STRONG_BACKUP_PASSPHRASE"
EOF
sudo chmod 600 /etc/taskboard/backup.env

sudo cp /var/www/taskboard/deploy/backup-mongodb.sh /usr/local/bin/taskboard-backup-mongodb.sh
sudo chmod 700 /usr/local/bin/taskboard-backup-mongodb.sh

# Test manual encrypted backup run
sudo /usr/local/bin/taskboard-backup-mongodb.sh
```
Schedule daily at `02:30 UTC` via root cron (`sudo crontab -e`):
```cron
30 2 * * * /usr/local/bin/taskboard-backup-mongodb.sh >> /var/log/taskboard/backup.log 2>&1
```

---

## QA Verification Checklist

- **Auth:** Email register/login, Google OAuth + same-email account linking without duplicates, refresh cookie rotation + reuse revocation, logout, single-use hashed password reset.
- **Permissions (RBAC):** Non-member receives `403`; `member` cannot delete board, demote/remove members, or invite owners (`403`); last board owner cannot be removed/demoted (`400`).
- **Board & Card Operations:** Minimal/long (>200 chars)/special-char cards, rapid `Enter` card creation without duplicates, checklist progress (`0% → 33% → 100% → 67%`), `http`/`https` attachment link validation, due date invalid-input rejection, `Overdue` filter, and `@hello-pangea/dnd` list/card order persistence across reloads.
- **Automation Reliability:** `To Do` rule runs once when enabled, skips non-`To Do` lists, does not run when disabled, logs execution history in **Automation logs**, avoids duplicate labels/comments or move loops, and leaves unrelated cards unmodified.

---

## Enterprise Zero-Trust Security Gateway (`https://taskboard.whitelabelmedia.in`)

- **Security Architecture & Modules (`server/src/security/`):** Centralized request context, CSP/HSTS headers, CSRF origin/fetch-metadata protection, recursive NoSQL operator injection blocking, `scrypt` password hashing with transparent legacy `bcryptjs` upgrade, RFC 6238 TOTP MFA, account lockout & emergency suspension, AES-256-GCM field & document vault encryption (`server/storage/private_vault/`), PDF signature/structure validation & quarantine, explainable threat scoring, append-only HMAC hash-chained `SecurityAuditLog`, and Security Admin Console (`/security`).
- **Promote an Initial Security Administrator:**
  ```bash
  cd server
  node src/utils/promoteSecurityAdmin.js <user-email>
  ```
- **Security Documentation (`docs/security/`):**
  - `SECURITY_AUDIT_REPORT.md`
  - `SECURITY_ARCHITECTURE.md`
  - `CUSTOMER_DATA_PROTECTION.md`
  - `VEHICLE_DOCUMENT_SECURITY.md`
  - `ENCRYPTION_AND_KEY_MANAGEMENT.md`
  - `ACCESS_CONTROL_MATRIX.md`
  - `API_SECURITY_INVENTORY.md`
  - `INCIDENT_RESPONSE_PLAN.md`
  - `BACKUP_AND_DISASTER_RECOVERY.md`
  - `PRODUCTION_SECURITY_CHECKLIST.md`
  - `SECURITY_TEST_REPORT.md`
  - `ROLLBACK_PLAN.md`
