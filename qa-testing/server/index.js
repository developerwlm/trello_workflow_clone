import { execSync } from 'child_process';
import cors from 'cors';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer } from 'ws';
import { getBugs, updateBug } from './bugTracker.js';
import { computeSummaryMetrics, generateHtmlReport, generatePdfReport } from './reportGenerator.js';
import {
  isPausedGate,
  isStopRequested,
  pauseRun,
  resumeRun,
  setBroadcast,
  startSuiteRun,
  stopRun,
} from './runner.js';
import {
  addMediaItem,
  appendLog,
  clearExecutionLogs,
  DIRS,
  getState,
  QA_ROOT,
  readConfig,
  readInventories,
  saveState,
  writeConfig,
} from './stateStore.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '15mb' }));

app.use('/qa-media/screenshots', express.static(DIRS.screenshots));
app.use('/qa-media/videos', express.static(DIRS.videos));
app.use('/qa-media/artifacts', express.static(DIRS.artifacts));
app.use('/qa-media/reports', express.static(DIRS.reports));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/qa-ws' });

const clients = new Set();

function broadcast(payload) {
  const raw = JSON.stringify(payload);
  for (const client of clients) {
    if (client.readyState === 1) {
      client.send(raw);
    }
  }
}

setBroadcast(broadcast);

wss.on('connection', (ws) => {
  clients.add(ws);
  ws.send(
    JSON.stringify({
      type: 'state_update',
      state: getState(),
      summary: computeSummaryMetrics(),
      bugs: getBugs(),
      inventories: readInventories(),
      config: readConfig(),
    })
  );
  ws.on('close', () => clients.delete(ws));
});

app.get('/qa-api/health', (_req, res) => {
  res.json({ ok: true, status: getState().status });
});

app.get('/qa-api/state', (_req, res) => {
  res.json({
    success: true,
    state: getState(),
    summary: computeSummaryMetrics(),
    bugs: getBugs(),
    inventories: readInventories(),
    config: readConfig(),
  });
});

app.get('/qa-api/inventories', (_req, res) => {
  res.json({ success: true, inventories: readInventories() });
});

app.post('/qa-api/discover', (_req, res) => {
  try {
    execSync('node scripts/discover-project.mjs', { cwd: QA_ROOT, encoding: 'utf8' });
    const inventories = readInventories();
    appendLog('info', 'discovery', 'Re-ran static project discovery inventories');
    saveState();
    broadcast({ type: 'state_update', state: getState(), inventories });
    res.json({ success: true, inventories });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/qa-api/run/:suite', (req, res) => {
  const { suite } = req.params;
  const result = startSuiteRun(suite);
  if (!result.started) {
    return res.status(409).json({ success: false, message: result.reason });
  }
  return res.status(202).json({ success: true, ...result });
});

app.post('/qa-api/control/pause', (_req, res) => {
  const ok = pauseRun();
  res.status(ok ? 200 : 400).json({ success: ok });
});

app.post('/qa-api/control/resume', (_req, res) => {
  const ok = resumeRun();
  res.status(ok ? 200 : 400).json({ success: ok });
});

app.post('/qa-api/control/stop', (_req, res) => {
  const ok = stopRun();
  res.status(ok ? 200 : 400).json({ success: ok });
});

app.get('/qa-api/control/gate', (_req, res) => {
  res.json({
    paused: isPausedGate(),
    stopped: isStopRequested(),
  });
});

app.post('/qa-api/telemetry', (req, res) => {
  const {
    eventType,
    currentUrl,
    currentPage,
    currentModule,
    currentTestCase,
    currentUserRole,
    currentAction,
    status,
    stepCount,
    totalExpectedSteps,
    visitedRoute,
    screenshotBase64,
    saveToGallery,
    testName,
    failureDesc,
  } = req.body || {};

  const state = getState();
  const lb = state.liveBrowser;

  if (typeof currentUrl === 'string') lb.currentUrl = currentUrl;
  if (typeof currentPage === 'string') lb.currentPage = currentPage;
  if (typeof currentModule === 'string') lb.currentModule = currentModule;
  if (typeof currentTestCase === 'string') lb.currentTestCase = currentTestCase;
  if (typeof currentUserRole === 'string') lb.currentUserRole = currentUserRole;
  if (typeof currentAction === 'string') lb.currentAction = currentAction;
  if (typeof status === 'string') lb.status = status;
  if (typeof stepCount === 'number') lb.stepCount = stepCount;
  if (typeof totalExpectedSteps === 'number') lb.totalExpectedSteps = totalExpectedSteps;
  lb.updatedAt = new Date().toISOString();

  const rawPath = visitedRoute || (() => {
    try {
      return currentUrl ? new URL(currentUrl).pathname : '';
    } catch {
      return '';
    }
  })();
  if (rawPath) {
    const normalized = rawPath
      .replace(/\/boards\/[a-f0-9]{24}/i, '/boards/:id')
      .replace(/\/u\/[^/]+\//i, '/u/:username/')
      .replace(/\/workspace\/(members|settings|export)/i, '/workspace/:section');
    const set = new Set(state.coverage.frontendRoutesTested || []);
    set.add(normalized);
    state.coverage.frontendRoutesTested = [...set];
  }

  if (screenshotBase64) {
    const buffer = Buffer.from(screenshotBase64, 'base64');
    const latestFile = path.join(DIRS.screenshots, 'live-latest.png');
    fs.writeFileSync(latestFile, buffer);
    lb.screenshotUrl = `/qa-media/screenshots/live-latest.png?t=${Date.now()}`;

    if (saveToGallery) {
      const fileName = `capture-${Date.now()}.png`;
      fs.writeFileSync(path.join(DIRS.screenshots, fileName), buffer);
      addMediaItem({
        kind: 'screenshot',
        testName: testName || currentTestCase || 'Browser Step',
        userRole: currentUserRole || '',
        pageUrl: currentUrl || '',
        status: status === 'failed' ? 'failed' : 'passed',
        failureDesc: failureDesc || '',
        fileUrl: `/qa-media/screenshots/${fileName}`,
      });
    }
  }

  const evt = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ts: lb.updatedAt,
    eventType: eventType || 'step',
    action: currentAction || '',
    url: currentUrl || '',
    role: currentUserRole || '',
    testCase: currentTestCase || '',
    status: status || 'running',
  };
  lb.events = [evt, ...(lb.events || [])].slice(0, 60);

  if (currentAction) {
    appendLog(status === 'failed' ? 'error' : 'info', 'frontend', `${currentAction}${currentUrl ? ` (${currentUrl})` : ''}`);
  }

  broadcast({ type: 'live_browser', liveBrowser: lb, summary: computeSummaryMetrics() });
  res.json({ success: true });
});

app.get('/qa-api/bugs', (_req, res) => {
  res.json({ success: true, bugs: getBugs() });
});

app.patch('/qa-api/bugs/:id', (req, res) => {
  const updated = updateBug(req.params.id, req.body || {});
  if (!updated) {
    return res.status(404).json({ success: false, message: 'Bug not found' });
  }
  broadcast({ type: 'bugs_update', bugs: getBugs() });
  return res.json({ success: true, bug: updated });
});

app.post('/qa-api/bugs/:id/retest', (req, res) => {
  const bug = getBugs().find((b) => b.id === req.params.id);
  if (!bug) {
    return res.status(404).json({ success: false, message: 'Bug not found' });
  }
  const result = startSuiteRun(bug.suiteId || 'full');
  if (!result.started) {
    return res.status(409).json({ success: false, message: result.reason });
  }
  return res.status(202).json({ success: true, ...result });
});

app.get('/qa-api/config', (_req, res) => {
  res.json({ success: true, config: readConfig() });
});

app.patch('/qa-api/config', (req, res) => {
  const next = writeConfig(req.body || {});
  appendLog('info', 'settings', 'Updated QA settings configuration');
  saveState();
  res.json({ success: true, config: next });
});

app.post('/qa-api/logs/clear', (_req, res) => {
  clearExecutionLogs();
  broadcast({ type: 'state_update', state: getState() });
  res.json({ success: true });
});

app.post('/qa-api/reports/generate', async (_req, res) => {
  try {
    const htmlPath = generateHtmlReport();
    const pdfPath = await generatePdfReport();
    appendLog('info', 'reports', 'Generated HTML & PDF QA reports');
    saveState();
    res.json({
      success: true,
      htmlUrl: '/qa-api/reports/html',
      pdfUrl: '/qa-api/reports/pdf',
      htmlPath,
      pdfPath,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/qa-api/reports/html', (_req, res) => {
  const htmlPath = generateHtmlReport();
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.sendFile(htmlPath);
});

app.get('/qa-api/reports/pdf', async (_req, res) => {
  try {
    const pdfPath = await generatePdfReport();
    res.download(pdfPath, 'taskboard-qa-report.pdf');
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

const port = Number(process.env.QA_CONTROLLER_PORT || readConfig().qaControllerPort || 4001);
server.listen(port, () => {
  console.log(`[TaskBoard QA Controller] HTTP + WebSocket listening on http://localhost:${port}`);
});
