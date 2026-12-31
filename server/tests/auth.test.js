import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI =
  process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard_phase1_test';
process.env.JWT_ACCESS_SECRET = 'test_access_secret_32_characters_minimum_key';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_32_characters_minimum_key';
process.env.CLIENT_URL = 'http://localhost:5173';

const { default: createApp } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { findOrLinkGoogleUser } = await import('../src/config/passport.js');
const { default: User } = await import('../src/models/User.js');
const { generateResetToken, hashToken } = await import('../src/utils/tokens.js');

const app = createApp();

describe('Phase 1: Auth & Security Integration Tests', () => {
  before(async () => {
    await connectDB(process.env.MONGO_URI);
  });

  beforeEach(async () => {
    await mongoose.connection.db.dropDatabase();
    await User.syncIndexes();
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.db.dropDatabase();
    }
    await disconnectDB();
  });

  it('GET /api/health returns service ok', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.status, 'ok');
  });

  it('registers a user, sets httpOnly cookies, hides passwordHash, and rejects duplicate email', async () => {
    const agent = request.agent(app);
    const registerRes = await agent.post('/api/auth/register').send({
      name: 'Alice Dev',
      email: 'Alice@Example.com',
      password: 'Password123!',
    });

    assert.equal(registerRes.status, 201);
    assert.equal(registerRes.body.success, true);
    assert.equal(registerRes.body.user.email, 'alice@example.com');
    assert.equal(registerRes.body.user.passwordHash, undefined);

    const cookies = registerRes.headers['set-cookie'] || [];
    assert.ok(cookies.some((c) => c.startsWith('tb_access_token=') && c.includes('HttpOnly')));
    assert.ok(cookies.some((c) => c.startsWith('tb_refresh_token=') && c.includes('HttpOnly')));

    const meRes = await agent.get('/api/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.email, 'alice@example.com');

    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Alice Duplicate',
      email: 'alice@example.com',
      password: 'Password123!',
    });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.success, false);
  });

  it('returns consistent 400 validation errors and 401 for unauthenticated /me', async () => {
    const badRes = await request(app).post('/api/auth/register').send({
      name: '',
      email: 'not-an-email',
      password: '123',
    });
    assert.equal(badRes.status, 400);
    assert.equal(badRes.body.success, false);
    assert.ok(Array.isArray(badRes.body.errors));
    assert.ok(badRes.body.errors.length >= 2);

    const unauthRes = await request(app).get('/api/auth/me');
    assert.equal(unauthRes.status, 401);
    assert.equal(unauthRes.body.success, false);
  });

  it('logs in with valid credentials, rotates refresh tokens, and detects refresh reuse', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Bob Member',
      email: 'bob@example.com',
      password: 'StrongPassword1',
    });

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'bob@example.com',
      password: 'WrongPassword',
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'bob@example.com',
      password: 'StrongPassword1',
    });
    assert.equal(loginRes.status, 200);

    const initialCookies = loginRes.headers['set-cookie'];
    const initialRefreshCookie = initialCookies.find((c) =>
      c.startsWith('tb_refresh_token=')
    );
    assert.ok(initialRefreshCookie);

    // Wait a tick or rotate directly (jwt.sign has unique jti so token string changes)
    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [initialRefreshCookie]);
    assert.equal(refreshRes.status, 200);

    const rotatedCookies = refreshRes.headers['set-cookie'];
    const rotatedRefreshCookie = rotatedCookies.find((c) =>
      c.startsWith('tb_refresh_token=')
    );
    assert.notEqual(rotatedRefreshCookie, initialRefreshCookie);

    // Reusing the old refresh token should fail AND revoke the rotated session
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [initialRefreshCookie]);
    assert.equal(reuseRes.status, 401);

    const revokedFollowUp = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [rotatedRefreshCookie]);
    assert.equal(revokedFollowUp.status, 401);
  });

  it('links Google OAuth to existing email account without creating duplicates', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Carol Lead',
      email: 'carol@example.com',
      password: 'Password123!',
    });

    const linkedUser = await findOrLinkGoogleUser({
      id: 'google-uid-999',
      displayName: 'Carol Lead',
      emails: [{ value: 'Carol@Example.com', verified: true }],
      photos: [{ value: 'https://example.com/avatar.png' }],
      _json: { email_verified: true },
    });

    assert.equal(linkedUser.email, 'carol@example.com');
    assert.equal(linkedUser.googleId, 'google-uid-999');

    const totalUsers = await User.countDocuments({ email: 'carol@example.com' });
    assert.equal(totalUsers, 1);

    // Existing email+password login still works after linking
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'carol@example.com',
      password: 'Password123!',
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.user.hasGoogleLinked, true);

    // Unverified Google email is rejected
    await assert.rejects(
      () =>
        findOrLinkGoogleUser({
          id: 'google-unverified',
          displayName: 'Spoof',
          emails: [{ value: 'carol@example.com', verified: false }],
          _json: { email_verified: false },
        }),
      /not verified/i
    );
  });

  it('handles single-use hashed password reset and revokes active refresh sessions', async () => {
    const loginAgent = request.agent(app);
    await loginAgent.post('/api/auth/register').send({
      name: 'Dan Reset',
      email: 'dan@example.com',
      password: 'OldPassword123',
    });

    // Issue token directly via controller flow and check DB hash
    const forgotRes = await request(app).post('/api/auth/forgot-password').send({
      email: 'dan@example.com',
    });
    assert.equal(forgotRes.status, 200);

    const userWithReset = await User.findOne({ email: 'dan@example.com' }).select(
      '+resetPasswordTokenHash +resetPasswordExpiresAt'
    );
    assert.ok(userWithReset.resetPasswordTokenHash);
    assert.ok(userWithReset.resetPasswordExpiresAt > new Date());

    // Set known raw token to test end-to-end reset endpoint
    const { rawToken, tokenHash, expiresAt } = generateResetToken();
    userWithReset.resetPasswordTokenHash = tokenHash;
    userWithReset.resetPasswordExpiresAt = expiresAt;
    await userWithReset.save();

    assert.equal(hashToken(rawToken), tokenHash);

    const resetRes = await request(app).post('/api/auth/reset-password').send({
      token: rawToken,
      password: 'NewPassword456',
    });
    assert.equal(resetRes.status, 200);

    // Token cannot be reused
    const secondReset = await request(app).post('/api/auth/reset-password').send({
      token: rawToken,
      password: 'AnotherPassword789',
    });
    assert.equal(secondReset.status, 400);

    // Old session refresh token is revoked
    const refreshAfterReset = await loginAgent.post('/api/auth/refresh');
    assert.equal(refreshAfterReset.status, 401);

    // New password works
    const newLogin = await request(app).post('/api/auth/login').send({
      email: 'dan@example.com',
      password: 'NewPassword456',
    });
    assert.equal(newLogin.status, 200);
  });

  it('logs out and invalidates the refresh cookie', async () => {
    const agent = request.agent(app);
    await agent.post('/api/auth/register').send({
      name: 'Eve Logout',
      email: 'eve@example.com',
      password: 'Password123!',
    });

    const logoutRes = await agent.post('/api/auth/logout');
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await agent.get('/api/auth/me');
    assert.equal(meAfterLogout.status, 401);

    const refreshAfterLogout = await agent.post('/api/auth/refresh');
    assert.equal(refreshAfterLogout.status, 401);
  });
});
