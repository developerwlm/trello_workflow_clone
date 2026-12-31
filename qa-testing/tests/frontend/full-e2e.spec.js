import { test, expect } from '@playwright/test';
import { emitTelemetry } from './qaTelemetry.js';

const RUN_TAG = Date.now().toString(36);
const OWNER_EMAIL = `qa_owner_${RUN_TAG}@taskboard.qa`;
const MEMBER_EMAIL = `qa_member_${RUN_TAG}@taskboard.qa`;
const TEST_PASS = 'QaPassword123!';
const BOARD_TITLE = `[QA] Automated CRM ${RUN_TAG}`;

const FRONTEND_URL = process.env.QA_FRONTEND_URL || 'http://localhost:5173';
const BACKEND_URL = process.env.QA_BACKEND_URL || 'http://127.0.0.1:5000';
const DEV_MONGO_URI = process.env.QA_DEV_MONGO_URI || 'mongodb://127.0.0.1:27017/taskboard';

let mongoose;
let User;
let Workspace;
let Board;
let List;
let Card;
let Comment;
let Activity;
let AutomationRule;
let AutomationLog;
let Notification;

let ownerUser;
let memberUser;
let createdBoardId;
const TOTAL_STEPS = 22;
let stepCounter = 0;

async function stepEmit(page, { pageLabel, moduleName, testCase, role, action, status = 'running', saveToGallery = false }) {
  stepCounter += 1;
  await emitTelemetry(page, {
    eventType: 'step',
    currentPage: pageLabel,
    currentModule: moduleName,
    currentTestCase: testCase,
    currentUserRole: role,
    currentAction: action,
    status,
    stepCount: stepCounter,
    totalExpectedSteps: TOTAL_STEPS,
    saveToGallery,
    testName: testCase,
  });
}

test.describe.serial('TaskBoard Complete Desktop Visible E2E QA Suite', () => {
  const consoleErrors = [];
  const serverErrors = [];

  test.beforeAll(async () => {
    const m = await import('../../../server/node_modules/mongoose/index.js');
    mongoose = m.default;
    await mongoose.connect(DEV_MONGO_URI);

    User = (await import('../../../server/src/models/User.js')).default;
    Workspace = (await import('../../../server/src/models/Workspace.js')).default;
    Board = (await import('../../../server/src/models/Board.js')).default;
    List = (await import('../../../server/src/models/List.js')).default;
    Card = (await import('../../../server/src/models/Card.js')).default;
    Comment = (await import('../../../server/src/models/Comment.js')).default;
    Activity = (await import('../../../server/src/models/Activity.js')).default;
    AutomationRule = (await import('../../../server/src/models/AutomationRule.js')).default;
    AutomationLog = (await import('../../../server/src/models/AutomationLog.js')).default;
    Notification = (await import('../../../server/src/models/Notification.js')).default;

    // Seed disposable QA member account via API so registration rate-limits remain minimal
    const regMember = await fetch(`${BACKEND_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'QA Member User',
        email: MEMBER_EMAIL,
        password: TEST_PASS,
      }),
    });
    const memberJson = await regMember.json();
    memberUser = memberJson.user;
  });

  test.afterAll(async () => {
    // Strictly clean up ONLY QA records prefixed with RUN_TAG / qa_ emails
    if (mongoose?.connection?.readyState === 1) {
      const qaUsers = await User.find({ email: { $in: [OWNER_EMAIL, MEMBER_EMAIL] } }).select('_id');
      const qaUserIds = qaUsers.map((u) => u._id);

      const qaBoards = await Board.find({
        $or: [{ title: { $regex: `\\[QA\\].*${RUN_TAG}` } }, { owner: { $in: qaUserIds } }],
      }).select('_id');
      const qaBoardIds = qaBoards.map((b) => b._id);

      if (qaBoardIds.length > 0) {
        await Promise.all([
          List.deleteMany({ board: { $in: qaBoardIds } }),
          Card.deleteMany({ board: { $in: qaBoardIds } }),
          Comment.deleteMany({ board: { $in: qaBoardIds } }),
          Activity.deleteMany({ board: { $in: qaBoardIds } }),
          AutomationRule.deleteMany({ board: { $in: qaBoardIds } }),
          AutomationLog.deleteMany({ board: { $in: qaBoardIds } }),
          Notification.deleteMany({ board: { $in: qaBoardIds } }),
          Board.deleteMany({ _id: { $in: qaBoardIds } }),
        ]);
      }

      if (qaUserIds.length > 0) {
        await Promise.all([
          Notification.deleteMany({ recipient: { $in: qaUserIds } }),
          Workspace.deleteMany({ owner: { $in: qaUserIds } }),
          User.deleteMany({ _id: { $in: qaUserIds } }),
        ]);
      }

      await mongoose.disconnect();
    }
  });

  test('E2E-01: Auth validation, registration via UI, and MongoDB user verification', async ({ page }) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.setViewportSize({ width: 1366, height: 820 });
    await page.goto(`${FRONTEND_URL}/login`);
    await stepEmit(page, {
      pageLabel: '/login',
      moduleName: 'Authentication',
      testCase: 'E2E-01: Login & Register Forms',
      role: 'Unauthenticated Visitor',
      action: 'Browser launched — opened Login page',
    });

    // Empty login validation check
    await emitTelemetry(page, {
      eventType: 'route_verified',
      visitedRoute: '/login',
      currentPage: '/login',
      currentAction: 'Verified /login route',
    });
    await page.getByRole('button', { name: /^Log in$/i }).click();
    await expect(page.getByText(/Please enter both your email and password/i)).toBeVisible();

    // Check /reset-password (public invalid-token view) & forgot-password route
    await page.goto(`${FRONTEND_URL}/reset-password`);
    await emitTelemetry(page, {
      eventType: 'route_verified',
      visitedRoute: '/reset-password',
      currentPage: '/reset-password',
      currentAction: 'Verified /reset-password route',
    });
    await page.goto(`${FRONTEND_URL}/login`);

    await page.getByRole('link', { name: /Can't log in\?/i }).click();
    await expect(page).toHaveURL(/\/forgot-password/);
    await stepEmit(page, {
      pageLabel: '/forgot-password',
      moduleName: 'Authentication',
      testCase: 'E2E-01: Login & Register Forms',
      role: 'Unauthenticated Visitor',
      action: 'Navigated to Forgot Password route',
    });
    await emitTelemetry(page, {
      eventType: 'route_verified',
      visitedRoute: '/forgot-password',
      currentPage: '/forgot-password',
      currentAction: 'Verified /forgot-password route',
    });

    await page.getByRole('link', { name: /Return to log in/i }).click();
    await page.getByRole('link', { name: /Create an account/i }).click();
    await expect(page).toHaveURL(/\/register/);
    await emitTelemetry(page, {
      eventType: 'route_verified',
      visitedRoute: '/register',
      currentPage: '/register',
      currentAction: 'Verified /register route',
    });

    // Invalid short password test
    await page.locator('#register-name').fill('QA Owner User');
    await page.locator('#register-email').fill(OWNER_EMAIL);
    await page.locator('#register-password').fill('123');
    await page.getByRole('button', { name: /Sign up/i }).click();
    await expect(page.getByText(/Password must be at least 8 characters/i)).toBeVisible();

    // Valid registration submission
    await page.locator('#register-password').fill(TEST_PASS);
    await page.getByRole('button', { name: /Sign up/i }).click();
    await expect(page).toHaveURL(/\/boards/, { timeout: 15000 });

    ownerUser = await User.findOne({ email: OWNER_EMAIL }).lean();
    expect(ownerUser).toBeTruthy();
    expect(ownerUser.username).toBeTruthy();

    await stepEmit(page, {
      pageLabel: '/boards',
      moduleName: 'Authentication',
      testCase: 'E2E-01: Login & Register Forms',
      role: 'Workspace Admin / Owner',
      action: 'Registered QA Owner, verified MongoDB user record & landed on Boards Hub',
      saveToGallery: true,
    });
  });

  test('E2E-02: All discovered routes & responsive viewports (Desktop, Tablet, Mobile)', async ({ page }) => {
    test.slow();
    await page.goto(`${FRONTEND_URL}/login`);
    await page.locator('#login-email').fill(OWNER_EMAIL);
    await page.locator('#login-password').fill(TEST_PASS);
    await page.getByRole('button', { name: /^Log in$/i }).click();
    await expect(page).toHaveURL(/\/boards/);

    const routesToCheck = [
      { nav: '/', recordAs: '/' },
      { nav: '/boards', recordAs: '/boards' },
      { nav: '/templates', recordAs: '/templates' },
      { nav: '/home', recordAs: '/home' },
      { nav: '/workspace', recordAs: '/workspace' },
      { nav: '/workspace/boards', recordAs: '/workspace/boards' },
      { nav: '/workspace/members', recordAs: '/workspace/:section' },
      { nav: '/workspace/settings', recordAs: '/workspace/:section' },
      { nav: '/workspace/export', recordAs: '/workspace/:section' },
      { nav: `/u/${ownerUser.username}`, recordAs: '/u/:username' },
      { nav: `/u/${ownerUser.username}/profile`, recordAs: '/u/:username/profile' },
      { nav: `/u/${ownerUser.username}/activity`, recordAs: '/u/:username/activity' },
      { nav: `/u/${ownerUser.username}/cards`, recordAs: '/u/:username/cards' },
      { nav: `/u/${ownerUser.username}/account`, recordAs: '/u/:username/account' },
      { nav: `/u/${ownerUser.username}/account/applications`, recordAs: '/u/:username/account/applications' },
      { nav: `/u/${ownerUser.username}/labs`, recordAs: '/u/:username/labs' },
      { nav: `/u/${ownerUser.username}/boards`, recordAs: '/u/:username/boards' },
      { nav: '/settings/profile', recordAs: '/settings/profile' },
      { nav: '/settings/activity', recordAs: '/settings/activity' },
      { nav: '/settings/cards', recordAs: '/settings/cards' },
      { nav: '/settings/preferences', recordAs: '/settings/preferences' },
    ];

    for (const r of routesToCheck) {
      await page.goto(`${FRONTEND_URL}${r.nav}`);
      await page.waitForLoadState('domcontentloaded');
      const bodyTextLen = await page.evaluate(() => document.body.innerText.trim().length);
      expect(bodyTextLen).toBeGreaterThan(20);
      await emitTelemetry(page, {
        eventType: 'route_verified',
        currentPage: r.nav,
        currentModule: 'Frontend Routes',
        currentTestCase: 'E2E-02: All Routes & Responsive Viewports',
        currentUserRole: 'Workspace Admin / Owner',
        currentAction: `Verified route ${r.nav} rendered`,
        visitedRoute: r.recordAs,
      });
    }

    await stepEmit(page, {
      pageLabel: '/u/:username/labs',
      moduleName: 'Frontend Routes',
      testCase: 'E2E-02: All Routes & Responsive Viewports',
      role: 'Workspace Admin / Owner',
      action: `Verified ${routesToCheck.length} protected routes load without blank screens`,
    });

    // Responsive check across Desktop, Tablet, Mobile
    for (const vp of [
      { name: 'Desktop', width: 1366, height: 820 },
      { name: 'Tablet', width: 768, height: 1024 },
      { name: 'Mobile', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`${FRONTEND_URL}/boards`);
      await expect(page.getByText(/YOUR WORKSPACES/i)).toBeVisible();
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      expect(overflowPx).toBeLessThanOrEqual(4);
      await stepEmit(page, {
        pageLabel: `/boards (${vp.name})`,
        moduleName: 'Responsive UI',
        testCase: 'E2E-02: All Routes & Responsive Viewports',
        role: 'Workspace Admin / Owner',
        action: `Verified ${vp.name} (${vp.width}x${vp.height}) layout with zero horizontal overflow`,
      });
    }

    await page.setViewportSize({ width: 1366, height: 820 });
  });

  test('E2E-03: Create Board validation, Board creation, Profile save & JSON File Export Download', async ({ page }) => {
    await page.goto(`${FRONTEND_URL}/login`);
    await page.locator('#login-email').fill(OWNER_EMAIL);
    await page.locator('#login-password').fill(TEST_PASS);
    await page.getByRole('button', { name: /^Log in$/i }).click();
    await expect(page).toHaveURL(/\/boards/);

    // Test Create new board empty title validation + valid create
    await page.getByRole('button', { name: /Create new board/i }).first().click();
    await page.locator('#new-board-title').focus();
    await page.locator('#new-board-title').blur();
    await expect(page.getByText(/Board title is required/i)).toBeVisible();

    await page.locator('#new-board-title').fill(BOARD_TITLE);
    await page
      .getByRole('dialog', { name: /Create board/i })
      .getByRole('button', { name: /^Create$/i })
      .click();
    await expect(page).toHaveURL(/\/boards\/[a-f0-9]{24}/, { timeout: 15000 });

    createdBoardId = page.url().split('/boards/')[1].split('?')[0];
    const dbBoard = await Board.findById(createdBoardId).lean();
    expect(dbBoard).toBeTruthy();
    expect(dbBoard.title).toBe(BOARD_TITLE);

    await stepEmit(page, {
      pageLabel: `/boards/${createdBoardId}`,
      moduleName: 'End-to-End Workflows',
      testCase: 'E2E-03: Create Board + Profile + Export',
      role: 'Board Owner',
      action: 'Created board in UI and verified Board record in MongoDB',
      saveToGallery: true,
    });

    // Edit Bio & download JSON Personal Data Export
    await page.goto(`${FRONTEND_URL}/u/${ownerUser.username}/profile`);
    await page.locator('textarea').fill('QA Automated Bio Verified');
    await page.getByRole('button', { name: /^Save$/i }).click();
    await expect(page.getByText(/saved/i).first()).toBeVisible();

    await page.goto(`${FRONTEND_URL}/u/${ownerUser.username}/account`);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Download personal data/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.json');

    await stepEmit(page, {
      pageLabel: `/u/${ownerUser.username}/account`,
      moduleName: 'File Export & Settings',
      testCase: 'E2E-03: Create Board + Profile + Export',
      role: 'Board Owner',
      action: `Verified JSON file download (${download.suggestedFilename()}) & profile save`,
    });
  });

  test('E2E-04: Lists, Cards, Checklist, Attachment XSS validation, Comments, Views & Automations', async ({ page }) => {
    test.slow();
    await page.goto(`${FRONTEND_URL}/login`);
    await page.locator('#login-email').fill(OWNER_EMAIL);
    await page.locator('#login-password').fill(TEST_PASS);
    await page.getByRole('button', { name: /^Log in$/i }).click();
    await expect(page).toHaveURL(/\/boards/, { timeout: 15000 });
    await page.goto(`${FRONTEND_URL}/boards/${createdBoardId}`);
    await expect(page.getByRole('button', { name: /Add another list/i })).toBeVisible();

    // Add To Do and Doing lists
    await page.getByRole('button', { name: /Add another list/i }).click();
    await page.getByLabel('Enter list name').fill('To Do');
    await page.getByRole('button', { name: /^Add list$/i }).click();

    if (!(await page.getByLabel('Enter list name').isVisible())) {
      await page.getByRole('button', { name: /Add another list/i }).click();
    }
    await page.getByLabel('Enter list name').fill('Doing');
    await page.getByRole('button', { name: /^Add list$/i }).click();

    await stepEmit(page, {
      pageLabel: `/boards/${createdBoardId}`,
      moduleName: 'Kanban Board UI',
      testCase: 'E2E-04: Lists, Cards & Modal Flows',
      role: 'Board Owner',
      action: 'Created To Do & Doing lists',
    });

    // Add a card inside To Do
    await page.getByRole('button', { name: /Add a card/i }).first().click();
    await page.getByPlaceholder(/Enter a title or paste a link/i).fill('[QA] Interactive Feature Card');
    await page.getByRole('button', { name: /^Add card$/i }).click();

    // Open Card Modal
    await page.getByText('[QA] Interactive Feature Card').click();
    await expect(page.getByRole('dialog')).toBeVisible();

    // Test Attachment URL XSS validation inside CardModal
    await page.getByRole('button', { name: /^Attachment$/i }).click();
    await page.locator('#attach-url-input').fill('javascript:alert(1)');
    await page.getByRole('button', { name: /^Attach$/i }).click();
    await expect(page.getByText(/Only http:\/\/ and https:\/\/ links are allowed/i)).toBeVisible();

    await page.locator('#attach-url-input').fill('https://example.com/qa-docs');
    await page.getByRole('button', { name: /^Attach$/i }).click();

    // Add Checklist item
    await page.getByRole('button', { name: /^Checklist$/i }).click();
    await page.getByRole('dialog', { name: /Add checklist/i }).getByRole('button', { name: /^Add$/i }).click();
    await page.getByRole('button', { name: /Add an item/i }).click();
    await page.getByPlaceholder('Add an item').fill('Verify checklist persistence');
    await page.getByRole('button', { name: /^Add$/i }).last().click();
    await page.getByRole('button', { name: /^Cancel$/i }).first().click();

    // Add Comment
    await page.getByRole('button', { name: /Write a comment/i }).click();
    await page.getByPlaceholder(/Write a comment/i).fill('Verified E2E card comment');
    await page
      .getByRole('complementary', { name: 'Comments and activity' })
      .getByRole('button', { name: /^Save$/i })
      .click();
    await expect(page.getByText('Verified E2E card comment')).toBeVisible();

    // Close modal & check DB card
    await page.keyboard.press('Escape');
    const dbCard = await Card.findOne({ board: createdBoardId, title: '[QA] Interactive Feature Card' }).lean();
    expect(dbCard).toBeTruthy();
    expect(dbCard.attachments.length).toBe(1);

    await stepEmit(page, {
      pageLabel: `/boards/${createdBoardId}`,
      moduleName: 'Kanban Board UI',
      testCase: 'E2E-04: Lists, Cards & Modal Flows',
      role: 'Board Owner',
      action: 'Verified Card attachment validation, comment posting & MongoDB state',
      saveToGallery: true,
    });

    // Cycle Alternate Views (Table, Calendar, Dashboard, Timeline, Board)
    for (const viewLabel of ['Table', 'Calendar', 'Dashboard', 'Timeline', 'Board']) {
      await page.getByRole('button', { name: 'Switch board view' }).click();
      await page
        .getByRole('dialog', { name: 'Views' })
        .getByRole('button', { name: viewLabel, exact: true })
        .click();
      await stepEmit(page, {
        pageLabel: `/boards/${createdBoardId}?view=${viewLabel.toLowerCase()}`,
        moduleName: 'Board Views',
        testCase: 'E2E-04: Lists, Cards & Modal Flows',
        role: 'Board Owner',
        action: `Switched board view to ${viewLabel}`,
      });
    }

    // Bottom Workspace Dock toggles
    const workspaceDock = page.getByRole('navigation', { name: 'Board workspace views' });
    await workspaceDock.getByRole('button', { name: /^Inbox$/i }).click();
    await workspaceDock.getByRole('button', { name: /^Planner$/i }).click();
    await workspaceDock.getByRole('button', { name: /^Switch boards$/i }).click();
    await page.keyboard.press('Escape');
  });

  test('E2E-05: Share board with Member role, verify Guest Workspaces & RBAC denial, then cleanup', async ({
    page,
    browser,
  }) => {
    await page.goto(`${FRONTEND_URL}/login`);
    await page.locator('#login-email').fill(OWNER_EMAIL);
    await page.locator('#login-password').fill(TEST_PASS);
    await page.getByRole('button', { name: /^Log in$/i }).click();
    await expect(page).toHaveURL(/\/boards/, { timeout: 15000 });
    await page.goto(`${FRONTEND_URL}/boards/${createdBoardId}`);

    // Invite MEMBER_EMAIL via Share Modal
    await page.getByRole('button', { name: /^Share$/i }).click();
    await page.getByLabel('Invite user by email').fill(MEMBER_EMAIL);
    await page
      .getByRole('dialog', { name: /Share board/i })
      .getByRole('button', { name: /^Share$/i })
      .click();
    await expect(
      page.getByRole('dialog', { name: /Share board/i }).getByText(MEMBER_EMAIL, { exact: true })
    ).toBeVisible();
    await page.keyboard.press('Escape');

    // Open second context as Member role to verify GUEST WORKSPACES & backend RBAC
    const memberCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const memberPage = await memberCtx.newPage();

    await memberPage.goto(`${FRONTEND_URL}/login`);
    await memberPage.locator('#login-email').fill(MEMBER_EMAIL);
    await memberPage.locator('#login-password').fill(TEST_PASS);
    await memberPage.getByRole('button', { name: /^Log in$/i }).click();
    await expect(memberPage).toHaveURL(/\/boards/);

    await expect(memberPage.getByText(/GUEST WORKSPACES/i)).toBeVisible();
    await expect(memberPage.getByText(BOARD_TITLE).first()).toBeVisible();

    await stepEmit(memberPage, {
      pageLabel: '/boards',
      moduleName: 'User Roles & Guest Sharing',
      testCase: 'E2E-05: Cross-Workspace Guest & RBAC',
      role: 'External Board Member / Guest',
      action: 'Verified shared board visible under GUEST WORKSPACES for invited member',
      saveToGallery: true,
    });

    // Attempt forbidden board deletion via Member session -> must return 403
    const forbiddenStatus = await memberPage.evaluate(async (bId) => {
      const res = await fetch(`/api/boards/${bId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      return res.status;
    }, createdBoardId);
    expect([401, 403]).toContain(forbiddenStatus);

    await memberCtx.close();

    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);

    await stepEmit(page, {
      pageLabel: `/boards/${createdBoardId}`,
      moduleName: 'Frontend E2E Complete',
      testCase: 'E2E-05: Cross-Workspace Guest & RBAC',
      role: 'Board Owner',
      action: 'All desktop visible browser E2E checks passed with zero console or 500 errors',
      status: 'passed',
    });
  });
});
