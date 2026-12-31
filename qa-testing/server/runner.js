import { spawn, execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { getBugs, markSuiteBugsRetested, recordBugFromFailure } from './bugTracker.js';
import { computeSummaryMetrics, generateHtmlReport, generatePdfReport } from './reportGenerator.js';
import {
  addMediaItem,
  appendLog,
  DIRS,
  getState,
  QA_ROOT,
  readConfig,
  readInventories,
  readJsonSafe,
  saveState,
} from './stateStore.js';

let activeChild = null;
let stopRequested = false;
let isPaused = false;
let pauseResolvers = [];
let broadcastFn = () => {};

export function setBroadcast(fn) {
  broadcastFn = fn;
}

function broadcast(type, payload = {}) {
  const state = getState();
  broadcastFn({
    type,
    state,
    summary: computeSummaryMetrics(),
    bugs: getBugs(),
    inventories: readInventories(),
    config: readConfig(),
    ...payload,
    timestamp: new Date().toISOString(),
  });
}

export function isPausedGate() {
  return isPaused;
}

export function isStopRequested() {
  return stopRequested;
}

async function waitIfPaused() {
  while (isPaused && !stopRequested) {
    await new Promise((resolve) => pauseResolvers.push(resolve));
  }
}

export function pauseRun() {
  const state = getState();
  if (state.status !== 'running') return false;
  isPaused = true;
  state.status = 'paused';
  state.liveBrowser.status = 'paused';
  state.liveBrowser.currentAction = 'Paused by operator';
  appendLog('warn', state.activeSuite || 'runner', 'Execution paused by user');
  saveState();
  broadcast('state_update', { state });
  return true;
}

export function resumeRun() {
  const state = getState();
  if (state.status !== 'paused' && !isPaused) return false;
  isPaused = false;
  state.status = 'running';
  state.liveBrowser.status = 'running';
  state.liveBrowser.currentAction = 'Resumed testing';
  const waiters = pauseResolvers.splice(0, pauseResolvers.length);
  waiters.forEach((resolve) => resolve());
  appendLog('info', state.activeSuite || 'runner', 'Execution resumed by user');
  saveState();
  broadcast('state_update', { state });
  return true;
}

export function stopRun() {
  const state = getState();
  if (state.status !== 'running' && state.status !== 'paused' && !activeChild) {
    return false;
  }

  stopRequested = true;
  isPaused = false;
  const waiters = pauseResolvers.splice(0, pauseResolvers.length);
  waiters.forEach((resolve) => resolve());

  if (activeChild && activeChild.pid) {
    try {
      if (process.platform === 'win32') {
        execSync(`taskkill /PID ${activeChild.pid} /T /F`, { stdio: 'ignore' });
      } else {
        activeChild.kill('SIGTERM');
      }
    } catch {
      // Ignore already exited child process
    }
    activeChild = null;
  }

  state.status = 'stopped';
  state.finalStatus = 'INCOMPLETE';
  state.finishedAt = new Date().toISOString();
  state.activeSuite = null;
  state.liveBrowser.status = 'stopped';
  state.liveBrowser.currentAction = 'Stopped by operator';

  for (const mod of Object.values(state.modules)) {
    if (mod.status === 'running') {
      mod.status = 'stopped';
      mod.running = 0;
    }
  }

  appendLog('warn', 'runner', 'Test execution stopped and browser processes cleaned up');
  saveState();
  broadcast('state_update', { state });
  return true;
}

function recordCoverageFromCases(suiteId, cases) {
  const state = getState();
  const cov = state.coverage;
  const inventories = readInventories();

  if (suiteId === 'api') {
    cov.backendEndpointsTested = (inventories.backend?.endpoints || []).map(
      (e) => `${e.method} ${e.path}`
    );
  }
  if (suiteId === 'database') {
    cov.modelsTested = (inventories.database?.models || []).map((m) => m.model);
  }
  if (suiteId === 'user-roles') {
    cov.rolesTested = (inventories.roles?.roles || []).map((r) => r.id);
  }
  if (suiteId === 'frontend') {
    const passedSet = new Set(cases.filter((c) => c.status === 'passed').map((c) => c.title));
    if (passedSet.size === 0) {
      cov.workflowsTested = [];
    } else {
      cov.workflowsTested = (inventories.workflows?.workflows || []).map((w) => w.id);
    }
  }
  if (suiteId === 'security') {
    const findings = cases.map((c) => ({
      title: c.title,
      severity: c.status === 'failed' ? 'HIGH' : 'PASS',
      details: c.error || 'Verified security control',
    }));
    cov.securityFindings = findings;
  }
}

function collectPlaywrightMedia(reportJson) {
  const collected = [];

  function walkSuites(suites = []) {
    for (const s of suites) {
      for (const spec of s.specs || []) {
        for (const t of spec.tests || []) {
          for (const r of t.results || []) {
            for (const att of r.attachments || []) {
              if (!att.path || !fs.existsSync(att.path)) continue;
              const ext = path.extname(att.path).toLowerCase();
              const base = `${Date.now()}-${path.basename(att.path)}`;

              if (ext === '.png' || ext === '.jpg') {
                const dest = path.join(DIRS.screenshots, base);
                fs.copyFileSync(att.path, dest);
                collected.push({
                  kind: 'screenshot',
                  testName: spec.title,
                  fileUrl: `/qa-media/screenshots/${base}`,
                  status: r.status,
                  failureDesc: r.error?.message || '',
                });
              } else if (ext === '.webm') {
                const dest = path.join(DIRS.videos, base);
                fs.copyFileSync(att.path, dest);
                collected.push({
                  kind: 'video',
                  testName: spec.title,
                  fileUrl: `/qa-media/videos/${base}`,
                  status: r.status,
                  failureDesc: r.error?.message || '',
                });
              } else if (ext === '.zip') {
                const rel = path.relative(DIRS.artifacts, att.path).replace(/\\/g, '/');
                collected.push({
                  kind: 'trace',
                  testName: spec.title,
                  traceUrl: `/qa-media/artifacts/${rel}`,
                  status: r.status,
                  failureDesc: r.error?.message || '',
                });
              }
            }
          }
        }
      }
      if (s.suites) walkSuites(s.suites);
    }
  }

  walkSuites(reportJson?.suites || []);
  for (const item of collected) {
    addMediaItem(item);
  }
  return collected;
}

function parsePlaywrightResults(filePath) {
  const raw = readJsonSafe(filePath, null);
  if (!raw) return null;

  const cases = [];
  function walk(suites = []) {
    for (const s of suites) {
      for (const spec of s.specs || []) {
        for (const t of spec.tests || []) {
          const last = (t.results || [])[t.results.length - 1] || {};
          const rawStatus = last.status || t.status || 'skipped';
          const status =
            rawStatus === 'passed'
              ? 'passed'
              : rawStatus === 'skipped'
                ? 'skipped'
                : 'failed';
          cases.push({
            id: `${s.title}:${spec.title}`,
            title: spec.title,
            suite: 'frontend',
            status,
            durationMs: last.duration || 0,
            error: last.error?.message || '',
          });
        }
      }
      if (s.suites) walk(s.suites);
    }
  }
  walk(raw.suites || []);

  const media = collectPlaywrightMedia(raw);
  return { cases, media, stats: raw.stats || {} };
}

function parseJestResults(filePath, suiteId) {
  const raw = readJsonSafe(filePath, null);
  if (!raw) return null;

  const cases = [];
  for (const suiteRes of raw.testResults || []) {
    for (const assertion of suiteRes.assertionResults || []) {
      const status =
        assertion.status === 'passed'
          ? 'passed'
          : assertion.status === 'pending' || assertion.status === 'skipped'
            ? 'skipped'
            : 'failed';
      cases.push({
        id: assertion.fullName || assertion.title,
        title: assertion.title,
        suite: suiteId,
        status,
        durationMs: assertion.duration || 0,
        error: (assertion.failureMessages || []).join('\n').slice(0, 1200),
      });
    }
  }
  return { cases };
}

function spawnCommand(cmd, args, envExtra, suiteId) {
  return new Promise((resolve) => {
    const startTime = Date.now();
    const child = spawn(cmd, args, {
      cwd: QA_ROOT,
      env: { ...process.env, ...envExtra },
      shell: false,
      windowsHide: false,
    });
    activeChild = child;

    const handleOutput = (level, chunk) => {
      const lines = chunk.toString('utf8').split(/\r?\n/).filter((l) => l.trim());
      for (const line of lines) {
        const entry = appendLog(level, suiteId, line);
        broadcastFn({ type: 'log', entry, timestamp: entry.ts });
      }
    };

    child.stdout.on('data', (d) => handleOutput('info', d));
    child.stderr.on('data', (d) => handleOutput('warn', d));

    child.on('close', (code) => {
      if (activeChild === child) activeChild = null;
      resolve({ code, durationMs: Date.now() - startTime });
    });

    child.on('error', (err) => {
      if (activeChild === child) activeChild = null;
      appendLog('error', suiteId, err.message);
      resolve({ code: 1, durationMs: Date.now() - startTime });
    });
  });
}

async function runAuditScan() {
  const projectRoot = path.resolve(QA_ROOT, '..');
  const findings = [];
  for (const dirName of ['server', 'client']) {
    let rawJson = '';
    try {
      rawJson = execSync(`npm --prefix "${path.join(projectRoot, dirName)}" audit --json`, {
        timeout: 15000,
        encoding: 'utf8',
      });
    } catch (err) {
      rawJson = typeof err?.stdout === 'string' ? err.stdout : '';
    }
    try {
      const parsed = JSON.parse(rawJson || '{}');
      const v = parsed?.metadata?.vulnerabilities;
      if (v) {
        findings.push({
          title: `npm audit (${dirName})`,
          severity: (v.high || 0) + (v.critical || 0) > 0 ? 'HIGH' : 'INFO',
          details: `critical=${v.critical || 0}, high=${v.high || 0}, moderate=${v.moderate || 0}, low=${v.low || 0}`,
        });
        continue;
      }
    } catch {
      // Fall through if offline or non-JSON
    }
    findings.push({
      title: `npm audit (${dirName})`,
      severity: 'WARN',
      details: 'Audit unavailable offline or registry blocked.',
    });
  }
  return findings;
}

async function executeSingleSuite(suiteId) {
  const state = getState();
  const config = readConfig();
  const mod = state.modules[suiteId];
  if (!mod) return;

  await waitIfPaused();
  if (stopRequested) return;

  state.activeSuite = suiteId;
  mod.status = 'running';
  mod.running = 1;
  mod.lastRunAt = new Date().toISOString();
  appendLog('info', suiteId, `Starting suite: ${mod.label}`);
  saveState();
  broadcast('state_update', { state });

  let result;
  let parsed = null;

  if (suiteId === 'frontend') {
    state.coverage.frontendRoutesTested = [];
    state.liveBrowser.status = 'running';
    state.liveBrowser.browserName = config.headless
      ? 'Chromium (Headless)'
      : 'Chromium (Headed Desktop Visible)';
    state.liveBrowser.currentModule = 'Frontend E2E';
    state.liveBrowser.currentAction = 'Launching visible Chrome browser...';
    broadcast('live_browser', { liveBrowser: state.liveBrowser });

    const pwCli = path.join(QA_ROOT, 'node_modules', '@playwright', 'test', 'cli.js');
    result = await spawnCommand(
      process.execPath,
      [pwCli, 'test', 'tests/frontend/full-e2e.spec.js'],
      {
        QA_HEADLESS: String(Boolean(config.headless)),
        QA_SLOW_MO: String(config.slowMo ?? 300),
        QA_TIMEOUT_MS: String(config.timeoutMs ?? 60000),
        QA_FRONTEND_URL: config.frontendUrl || 'http://localhost:5173',
        QA_BACKEND_URL: config.backendUrl || 'http://127.0.0.1:5000',
        QA_DEV_MONGO_URI: config.devMongoUri || 'mongodb://127.0.0.1:27017/taskboard',
        QA_CONTROLLER_URL: `http://127.0.0.1:${config.qaControllerPort || 4001}`,
      },
      suiteId
    );
    parsed = parsePlaywrightResults(path.join(DIRS.reports, 'playwright-raw.json'));
  } else {
    const suiteFileMap = {
      api: 'tests/api/api.test.js',
      backend: 'tests/backend/backend.test.js',
      database: 'tests/database/database.test.js',
      'user-roles': 'tests/user-roles/roles.test.js',
      integration: 'tests/integration/integration.test.js',
      security: 'tests/security/security.test.js',
      regression: 'tests/regression/regression.test.js',
    };
    const outFile = path.join(DIRS.reports, `jest-${suiteId}.json`);
    const jestBin = path.join(QA_ROOT, 'node_modules', 'jest', 'bin', 'jest.js');

    result = await spawnCommand(
      process.execPath,
      [
        '--experimental-vm-modules',
        jestBin,
        suiteFileMap[suiteId],
        '--runInBand',
        '--json',
        `--outputFile=${outFile}`,
      ],
      {
        NODE_ENV: 'test',
        TEST_MONGO_URI: config.testMongoUri || 'mongodb://127.0.0.1:27017/taskboard_qa_test',
      },
      suiteId
    );
    parsed = parseJestResults(outFile, suiteId);
  }

  if (stopRequested) return;

  const cases = parsed?.cases || [];
  const passedCount = cases.filter((c) => c.status === 'passed').length;
  const failedCount = cases.filter((c) => c.status === 'failed').length;
  const skippedCount = cases.filter((c) => c.status === 'skipped').length;

  mod.total = cases.length;
  mod.passed = passedCount;
  mod.failed = failedCount;
  mod.skipped = skippedCount;
  mod.running = 0;
  mod.durationMs = result.durationMs;
  mod.cases = cases;
  mod.status =
    failedCount > 0 || result.code !== 0
      ? 'failed'
      : skippedCount > 0
        ? 'warning'
        : 'passed';

  if (cases.length === 0 && result.code !== 0) {
    mod.failed = 1;
    mod.total = 1;
    recordBugFromFailure({
      suiteId,
      testTitle: `${mod.label} execution error`,
      errorMessage: `Suite exited with code ${result.code} before reporting test cases.`,
      affectedModule: suiteId,
      severity: 'Critical',
    });
  } else {
    for (const c of cases) {
      if (c.status === 'failed') {
        const failureShot = (parsed?.media || []).find(
          (m) => m.kind === 'screenshot' && m.testName === c.title
        );
        recordBugFromFailure({
          suiteId,
          testTitle: c.title,
          errorMessage: c.error,
          affectedModule: suiteId,
          screenshotUrl: failureShot?.fileUrl || '',
          severity: suiteId === 'security' ? 'Critical' : 'High',
        });
      }
    }
    markSuiteBugsRetested(
      suiteId,
      cases.filter((c) => c.status === 'passed').map((c) => c.title)
    );
  }

  recordCoverageFromCases(suiteId, cases);

  if (suiteId === 'security') {
    const auditFindings = await runAuditScan();
    state.coverage.securityFindings = [
      ...(state.coverage.securityFindings || []),
      ...auditFindings,
    ];
  }

  appendLog(
    mod.status === 'failed' ? 'error' : 'info',
    suiteId,
    `Completed ${mod.label}: ${passedCount} passed, ${failedCount} failed, ${skippedCount} skipped (${(result.durationMs / 1000).toFixed(2)}s)`
  );
  saveState();
  broadcast('state_update', { state });
}

export async function startSuiteRun(target = 'full') {
  const state = getState();
  if (state.status === 'running' || state.status === 'paused') {
    return { started: false, reason: 'A test run is already in progress' };
  }

  const suitesToRun =
    target === 'full'
      ? ['frontend', 'api', 'backend', 'database', 'user-roles', 'integration', 'security', 'regression']
      : [target];

  for (const s of suitesToRun) {
    if (!state.modules[s]) {
      return { started: false, reason: `Unknown suite: ${s}` };
    }
  }

  stopRequested = false;
  isPaused = false;
  state.status = 'running';
  state.currentRunId = `run-${Date.now()}`;
  state.startedAt = new Date().toISOString();
  state.finishedAt = null;
  state.finalStatus = null;

  for (const s of suitesToRun) {
    state.modules[s].status = 'queued';
    state.modules[s].running = 0;
  }

  appendLog('info', 'runner', `Initiated QA run (${target})`);
  saveState();
  broadcast('state_update', { state });

  // Run asynchronously so HTTP caller receives immediate confirmation
  (async () => {
    try {
      for (const s of suitesToRun) {
        if (stopRequested) break;
        await executeSingleSuite(s);
      }

      if (!stopRequested) {
        const mods = Object.values(state.modules);
        const totalFailed = mods.reduce((sum, m) => sum + m.failed, 0);
        const totalPassed = mods.reduce((sum, m) => sum + m.passed, 0);
        const totalSkipped = mods.reduce((sum, m) => sum + m.skipped, 0);

        state.status = 'completed';
        state.activeSuite = null;
        state.finishedAt = new Date().toISOString();
        if (totalFailed > 0) {
          state.finalStatus = 'FAIL';
        } else if (totalPassed === 0) {
          state.finalStatus = 'INCOMPLETE';
        } else if (totalSkipped > 0) {
          state.finalStatus = 'PASS WITH WARNINGS';
        } else {
          state.finalStatus = 'PASS';
        }

        state.liveBrowser.status = 'idle';
        state.liveBrowser.currentAction = `Finished run (${state.finalStatus})`;
        generateHtmlReport();
        try {
          await generatePdfReport();
        } catch (err) {
          appendLog('warn', 'report', `PDF export warning: ${err.message}`);
        }
        appendLog('info', 'runner', `Full run completed with final status: ${state.finalStatus}`);
        saveState();
        broadcast('state_update', { state });
      }
    } catch (err) {
      state.status = 'completed';
      state.finalStatus = 'FAIL';
      state.finishedAt = new Date().toISOString();
      state.activeSuite = null;
      appendLog('error', 'runner', `Unexpected runner error: ${err.message}`);
      saveState();
      broadcast('state_update', { state });
    }
  })();

  return { started: true, runId: state.currentRunId };
}
