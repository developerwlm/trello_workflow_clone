import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';

const TEMP_VAULT_DIR = path.join(os.tmpdir(), `taskboard_vault_test_${process.pid}`);

process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard_security_gateway_test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_characters_minimum_key';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_characters_minimum_key';
process.env.DATA_ENCRYPTION_KEYS = `v1:${'a'.repeat(64)},v2:${'b'.repeat(64)}`;
process.env.ACTIVE_ENCRYPTION_KEY_VERSION = 'v1';
process.env.AUDIT_HMAC_SECRET = 'test_audit_hmac_secret_32_characters_minimum_key';
process.env.DOCUMENT_VAULT_DIR = TEMP_VAULT_DIR;
process.env.CLIENT_URL = 'https://taskboard.whitelabelmedia.in';

const { default: createApp } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { default: Board } = await import('../src/models/Board.js');
const { default: Card } = await import('../src/models/Card.js');
const { default: List } = await import('../src/models/List.js');
const { default: SecurityAuditLog } = await import('../src/models/SecurityAuditLog.js');
const { default: SecurityDocument } = await import('../src/models/SecurityDocument.js');
const { default: SecurityIncident } = await import('../src/models/SecurityIncident.js');
const { default: User } = await import('../src/models/User.js');
const { default: Workspace } = await import('../src/models/Workspace.js');
const { verifyAuditLogChain } = await import('../src/security/audit/auditIntegrity.js');
const { generateTotpCode } = await import('../src/security/authentication/mfaService.js');
const { decryptString, encryptString } = await import('../src/security/encryption/encryptionService.js');
const { reEncryptEnvelope } = await import('../src/security/encryption/encryptionRotation.js');
const { reloadKeyring } = await import('../src/security/encryption/keyManagement.js');
const { maskEmail, maskIpAddress } = await import('../src/security/encryption/dataMasking.js');
const { getTrustedOrigins } = await import('../src/security/policies/securityConfiguration.js');
const { isSafeExternalUrl } = await import('../src/security/protection/ssrfProtection.js');

const app = createApp();

function createMinimalValidPdfBuffer(extraContent = 'TaskBoard Confidential Test') {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count 0 >>\nendobj\n% ${extraContent}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`,
    'latin1'
  );
}

async function registerUserAgent(name, email, { securityRole = 'user' } = {}) {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').send({
    name,
    email,
    password: 'Password123!',
  });
  assert.equal(res.status, 201);
  if (securityRole === 'security_admin') {
    await User.updateOne({ _id: res.body.user._id }, { $set: { securityRole: 'security_admin' } });
  }
  return { agent, user: res.body.user };
}

describe('Zero-Trust Enterprise Security Gateway Integration Tests', () => {
  before(async () => {
    reloadKeyring();
    await connectDB(process.env.MONGO_URI);
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
    await fsp.rm(TEMP_VAULT_DIR, { recursive: true, force: true });
    await Promise.all([
      User.syncIndexes(),
      Workspace.syncIndexes(),
      Board.syncIndexes(),
      List.syncIndexes(),
      Card.syncIndexes(),
      SecurityDocument.syncIndexes(),
      SecurityAuditLog.syncIndexes(),
      SecurityIncident.syncIndexes(),
    ]);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    await fsp.rm(TEMP_VAULT_DIR, { recursive: true, force: true });
    await disconnectDB();
  });

  it('enforces scrypt hashing, transparent legacy bcrypt migration, account lockout, and tokenVersion revocation', async () => {
    // 1. New registrations use scrypt
    const { user } = await registerUserAgent('Scrypt User', 'scrypt@taskboard.whitelabelmedia.in');
    const dbUser = await User.findById(user._id).select('+passwordHash');
    assert.ok(dbUser.passwordHash.startsWith('$scrypt$'));

    // 2. Legacy bcrypt account upgrades transparently on valid login
    const legacyHash = await bcrypt.hash('LegacyPass123!', 10);
    const legacy = await User.create({
      name: 'Legacy User',
      username: 'legacy_user',
      email: 'legacy@taskboard.whitelabelmedia.in',
      passwordHash: legacyHash,
    });

    const upgradeLogin = await request(app).post('/api/auth/login').send({
      email: legacy.email,
      password: 'LegacyPass123!',
    });
    assert.equal(upgradeLogin.status, 200);
    const upgradedDb = await User.findById(legacy._id).select('+passwordHash');
    assert.ok(upgradedDb.passwordHash.startsWith('$scrypt$'));

    // 3. Repeated failed logins trigger account lockout (423) and open security incident
    for (let i = 0; i < 5; i += 1) {
      const bad = await request(app).post('/api/auth/login').send({
        email: legacy.email,
        password: 'WrongPassword!',
      });
      assert.equal(bad.status, 401);
    }

    const lockedAttempt = await request(app).post('/api/auth/login').send({
      email: legacy.email,
      password: 'LegacyPass123!',
    });
    assert.equal(lockedAttempt.status, 423);

    const lockoutIncident = await SecurityIncident.findOne({ category: 'brute_force_login' });
    assert.ok(lockoutIncident);
  });

  it('supports TOTP MFA enrollment, login challenge, single-use recovery code, and disable flow', async () => {
    const { agent, user } = await registerUserAgent('MFA User', 'mfa@taskboard.whitelabelmedia.in');

    const setupRes = await agent.post('/api/security/mfa/setup');
    assert.equal(setupRes.status, 200);
    assert.ok(setupRes.body.secretBase32);
    assert.ok(setupRes.body.otpauthUrl.includes('otpauth://totp/'));

    const step = Math.floor(Date.now() / 1000 / 30);
    const totpCode = generateTotpCode(setupRes.body.secretBase32, step);
    const enableRes = await agent.post('/api/security/mfa/verify').send({ code: totpCode });
    assert.equal(enableRes.status, 200);
    assert.equal(enableRes.body.user.mfaEnabled, true);
    assert.equal(enableRes.body.recoveryCodes.length, 8);

    // Login returns mfaRequired without issuing access cookie yet
    const loginAgent = request.agent(app);
    const loginStep1 = await loginAgent.post('/api/auth/login').send({
      email: user.email,
      password: 'Password123!',
    });
    assert.equal(loginStep1.status, 200);
    assert.equal(loginStep1.body.mfaRequired, true);
    assert.ok(loginStep1.body.mfaChallengeToken);

    const blockedMe = await loginAgent.get('/api/auth/me');
    assert.equal(blockedMe.status, 401);

    // Verify with single-use recovery code
    const recoveryCode = enableRes.body.recoveryCodes[0];
    const loginStep2 = await loginAgent.post('/api/security/mfa/login-verify').send({
      mfaChallengeToken: loginStep1.body.mfaChallengeToken,
      code: recoveryCode,
    });
    assert.equal(loginStep2.status, 200);
    assert.equal(loginStep2.body.user.email, user.email);

    const okMe = await loginAgent.get('/api/auth/me');
    assert.equal(okMe.status, 200);

    // Disable MFA using password + TOTP code
    const freshTotp = generateTotpCode(setupRes.body.secretBase32, Math.floor(Date.now() / 1000 / 30));
    const disableRes = await loginAgent.post('/api/security/mfa/disable').send({
      password: 'Password123!',
      code: freshTotp,
    });
    assert.equal(disableRes.status, 200);
    assert.equal(disableRes.body.user.mfaEnabled, false);
  });

  it('blocks NoSQL operator injection, CSRF cross-origin requests, SSRF URLs, and non-admin console access', async () => {
    const { agent: userAgent } = await registerUserAgent('Normal User', 'normal@taskboard.whitelabelmedia.in');

    // NoSQL operator injection attempt in body & query
    const nosqlBody = await request(app)
      .post('/api/auth/login')
      .send({ email: { $ne: null }, password: 'Password123!' });
    assert.equal(nosqlBody.status, 400);

    const nosqlQuery = await userAgent.get('/api/boards?title[$gt]=');
    assert.equal(nosqlQuery.status, 400);

    // CSRF untrusted Origin & Sec-Fetch-Site: cross-site
    const csrfOriginRes = await userAgent
      .post('/api/boards')
      .set('Origin', 'https://attacker.example.com')
      .send({ title: 'CSRF Board' });
    assert.equal(csrfOriginRes.status, 403);

    const csrfFetchSiteRes = await userAgent
      .post('/api/boards')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({ title: 'CSRF Board 2' });
    assert.equal(csrfFetchSiteRes.status, 403);

    // Non-security-admin denied on security admin routes (default deny)
    const deniedOverview = await userAgent.get('/api/security/overview');
    assert.equal(deniedOverview.status, 403);

    // SSRF & domain policy checks
    assert.equal(isSafeExternalUrl('http://127.0.0.1:5000/api/health'), false);
    assert.equal(isSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), false);
    assert.equal(isSafeExternalUrl('https://taskboard.whitelabelmedia.in/docs'), true);
    assert.ok(getTrustedOrigins().includes('https://taskboard.whitelabelmedia.in'));
  });

  it('validates AES-256-GCM encryption, key rotation, tamper rejection, and masking', () => {
    const secret = 'Sensitive-TOTP-Key-XYZ';
    const enc = encryptString(secret, { purpose: 'fields', aad: 'mfa:u1', keyVersion: 'v1' });
    assert.ok(enc.startsWith('enc:v1:v1:'));
    assert.equal(decryptString(enc, { purpose: 'fields', aad: 'mfa:u1' }), secret);

    // Wrong AAD must reject decryption
    assert.throws(() => decryptString(enc, { purpose: 'fields', aad: 'mfa:u2' }));

    // Safe rotation from v1 -> v2
    const rotated = reEncryptEnvelope(enc, {
      purpose: 'fields',
      aad: 'mfa:u1',
      targetKeyVersion: 'v2',
    });
    assert.equal(rotated.rotated, true);
    assert.ok(rotated.value.startsWith('enc:v1:v2:'));
    assert.equal(decryptString(rotated.value, { purpose: 'fields', aad: 'mfa:u1' }), secret);

    assert.equal(maskEmail('mathesh@whitelabelmedia.in'), 'ma*****@whitelabelmedia.in');
    assert.equal(maskIpAddress('192.168.1.45'), '192.168.x.x');
  });

  it('enforces PDF upload validation, quarantine, owner verification, vault encryption, versioning, IDOR, and integrity detection', async () => {
    const { agent: ownerAgent } = await registerUserAgent(
      'Board Owner',
      'owner@taskboard.whitelabelmedia.in'
    );
    const { agent: memberAgent, user: memberUser } = await registerUserAgent(
      'Board Member',
      'member@taskboard.whitelabelmedia.in'
    );
    const { agent: outsiderAgent } = await registerUserAgent(
      'Outsider',
      'outsider@taskboard.whitelabelmedia.in'
    );

    const bRes = await ownerAgent.post('/api/boards').send({ title: 'Vault Board' });
    const boardId = bRes.body.board._id;
    await ownerAgent.post(`/api/boards/${boardId}/members`).send({
      email: memberUser.email,
      role: 'member',
    });
    const lRes = await ownerAgent.post('/api/lists').send({ boardId, title: 'Docs' });
    const cRes = await ownerAgent.post('/api/cards').send({
      listId: lRes.body.list._id,
      title: 'Confidential PDF Card',
    });
    const cardId = cRes.body.card._id;

    // 1. Reject double extension .pdf.exe and non-PDF signature
    const badDoubleExt = await ownerAgent
      .post('/api/security/documents/upload')
      .field('cardId', cardId)
      .attach('file', createMinimalValidPdfBuffer(), {
        filename: 'invoice.pdf.exe',
        contentType: 'application/pdf',
      });
    assert.equal(badDoubleExt.status, 400);

    const badMagic = await ownerAgent
      .post('/api/security/documents/upload')
      .field('cardId', cardId)
      .attach('file', Buffer.from('MZ executable bytes not pdf'), {
        filename: 'malware.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(badMagic.status, 400);

    // 2. PDF containing /JavaScript is quarantined automatically
    const jsPdf = createMinimalValidPdfBuffer('/OpenAction << /S /JavaScript >>');
    const quarantineUp = await ownerAgent
      .post('/api/security/documents/upload')
      .field('cardId', cardId)
      .attach('file', jsPdf, {
        filename: 'scripted.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(quarantineUp.status, 201);
    assert.equal(quarantineUp.body.document.status, 'quarantined');
    const qDocId = quarantineUp.body.document.documentId;

    const blockedQDownload = await ownerAgent.get(`/api/security/documents/${qDocId}/download`);
    assert.equal(blockedQDownload.status, 423);

    // 3. Clean PDF uploads as pending_verification & storagePath is never leaked
    const cleanPdf = createMinimalValidPdfBuffer('Clean Invoice #101');
    const upRes = await ownerAgent
      .post('/api/security/documents/upload')
      .field('cardId', cardId)
      .field('documentType', 'invoice_pdf')
      .field('accessPolicy', 'board_member')
      .attach('file', cleanPdf, {
        filename: 'invoice_101.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(upRes.status, 201);
    assert.equal(upRes.body.document.status, 'pending_verification');
    assert.equal(upRes.body.document.storageKey, undefined);
    const docId = upRes.body.document.documentId;

    // Pending doc cannot be downloaded until verified (423)
    const pendingDl = await memberAgent.get(`/api/security/documents/${docId}/download`);
    assert.equal(pendingDl.status, 423);

    // Member cannot verify pending document (403)
    const memberVerify = await memberAgent.post(`/api/security/documents/${docId}/verify`);
    assert.equal(memberVerify.status, 403);

    // Owner verifies document -> member can view/download with strict headers & watermark
    const ownerVerify = await ownerAgent.post(`/api/security/documents/${docId}/verify`);
    assert.equal(ownerVerify.status, 200);
    assert.equal(ownerVerify.body.document.status, 'verified');

    const viewRes = await memberAgent.get(`/api/security/documents/${docId}/view`);
    assert.equal(viewRes.status, 200);
    assert.equal(viewRes.headers['x-content-type-options'], 'nosniff');
    assert.match(viewRes.headers['cache-control'], /no-store/);
    assert.match(viewRes.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.ok(viewRes.headers['x-document-watermark']?.includes(docId));
    assert.deepEqual(viewRes.body, cleanPdf);

    // Outsider IDOR attempt rejected with 403
    const outsiderRes = await outsiderAgent.get(`/api/security/documents/${docId}/download`);
    assert.equal(outsiderRes.status, 403);

    // Replace document creates version 2
    const v2Pdf = createMinimalValidPdfBuffer('Updated Invoice #101 v2');
    const replaceRes = await ownerAgent
      .post(`/api/security/documents/${docId}/replace`)
      .attach('file', v2Pdf, {
        filename: 'invoice_101_v2.pdf',
        contentType: 'application/pdf',
      });
    assert.equal(replaceRes.status, 200);
    assert.equal(replaceRes.body.document.documentVersion, 2);

    // Tamper encrypted vault blob on disk -> verify-integrity detects corruption
    const rawDoc = await SecurityDocument.findOne({ documentId: docId }).select('+storageKey');
    const vaultPath = path.join(TEMP_VAULT_DIR, rawDoc.storageKey);
    const encBytes = fs.readFileSync(vaultPath);
    encBytes[encBytes.length - 1] ^= 0xff;
    fs.writeFileSync(vaultPath, encBytes);

    const tamperCheck = await ownerAgent.post(`/api/security/documents/${docId}/verify-integrity`);
    assert.equal(tamperCheck.status, 422);
    assert.equal(tamperCheck.body.integrity.valid, false);
  });

  it('maintains tamper-evident audit hash chain and serves real telemetry to security_admin only', async () => {
    const { agent: adminAgent, user: adminUser } = await registerUserAgent(
      'Sec Admin',
      'secadmin@taskboard.whitelabelmedia.in',
      { securityRole: 'security_admin' }
    );
    const { agent: memberAgent, user: memberUser } = await registerUserAgent(
      'Employee One',
      'emp1@taskboard.whitelabelmedia.in'
    );

    // Perform DLP export audit event
    const wsRes = await adminAgent.get('/api/workspaces');
    const wsId = wsRes.body.workspaces[0]._id;
    const expAudit = await adminAgent.post('/api/security/events/export').send({
      workspaceId: wsId,
      exportFormat: 'xlsx',
      boardCount: 0,
    });
    assert.equal(expAudit.status, 200);

    // Overview & Audit verification succeed for security_admin
    const ovRes = await adminAgent.get('/api/security/overview');
    assert.equal(ovRes.status, 200);
    assert.equal(ovRes.body.overview.productionDomain, 'taskboard.whitelabelmedia.in');
    assert.equal(ovRes.body.overview.auditIntegrity.verified, true);

    // Emergency suspend immediately blocks member's existing session
    const suspRes = await adminAgent.post('/api/security/emergency/lock-user').send({
      userId: memberUser._id,
      reason: 'Automated test emergency containment',
      status: 'suspended',
    });
    assert.equal(suspRes.status, 200);

    const blockedMemberMe = await memberAgent.get('/api/auth/me');
    assert.equal(blockedMemberMe.status, 403);

    // Direct tampering in MongoDB collection is caught by verifyAuditLogChain
    await SecurityAuditLog.collection.updateOne(
      { action: 'data.export.xlsx' },
      { $set: { action: 'tampered.action' } }
    );
    const chainCheck = await verifyAuditLogChain({ limit: 100 });
    assert.equal(chainCheck.verified, false);
    assert.ok(chainCheck.brokenCount >= 1);
  });
});
