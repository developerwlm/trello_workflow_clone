import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const QA_ROOT = path.resolve(__dirname, '..');

export const DIRS = {
  inventories: path.join(QA_ROOT, 'inventories'),
  reports: path.join(QA_ROOT, 'reports'),
  screenshots: path.join(QA_ROOT, 'screenshots'),
  videos: path.join(QA_ROOT, 'videos'),
  logs: path.join(QA_ROOT, 'logs'),
  artifacts: path.join(QA_ROOT, 'reports', 'playwright-artifacts'),
};

for (const dir of Object.values(DIRS)) {
  fs.mkdirSync(dir, { recursive: true });
}

const STATE_FILE = path.join(DIRS.reports, 'latest-state.json');
const LOG_FILE = path.join(DIRS.logs, 'execution.log');
const CONFIG_FILE = path.join(QA_ROOT, 'qa-config.json');
const MEDIA_INDEX_FILE = path.join(DIRS.reports, 'media-gallery.json');

export const SUITE_DEFINITIONS = [
  { id: 'frontend', label: 'Frontend E2E (Visible Chrome)', type: 'playwright' },
  { id: 'api', label: 'Backend API Testing', type: 'jest' },
  { id: 'backend', label: 'Backend Logic & Services', type: 'jest' },
  { id: 'database', label: 'MongoDB Database Testing', type: 'jest' },
  { id: 'user-roles', label: 'User Role & RBAC Testing', type: 'jest' },
  { id: 'integration', label: 'Integration Testing', type: 'jest' },
  { id: 'security', label: 'Security & Audit Testing', type: 'jest' },
  { id: 'regression', label: 'Regression Suite', type: 'jest' },
];

export function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

export function readConfig() {
  return readJsonSafe(CONFIG_FILE, {
    frontendUrl: 'http://localhost:5173',
    backendUrl: 'http://127.0.0.1:5000',
    qaDashboardPort: 4000,
    qaControllerPort: 4001,
    testMongoUri: 'mongodb://127.0.0.1:27017/taskboard_qa_test',
    devMongoUri: 'mongodb://127.0.0.1:27017/taskboard',
    headless: false,
    slowMo: 300,
    timeoutMs: 60000,
    browser: 'chromium',
  });
}

export function writeConfig(nextConfig) {
  const merged = { ...readConfig(), ...nextConfig };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(merged, null, 2));
  return merged;
}

export function readInventories() {
  return {
    frontend: readJsonSafe(path.join(DIRS.inventories, 'frontend-inventory.json'), {}),
    backend: readJsonSafe(path.join(DIRS.inventories, 'backend-api-inventory.json'), {}),
    database: readJsonSafe(path.join(DIRS.inventories, 'database-inventory.json'), {}),
    roles: readJsonSafe(path.join(DIRS.inventories, 'user-role-inventory.json'), {}),
    workflows: readJsonSafe(path.join(DIRS.inventories, 'workflow-inventory.json'), {}),
  };
}

function createInitialModules() {
  const mods = {};
  for (const s of SUITE_DEFINITIONS) {
    mods[s.id] = {
      id: s.id,
      label: s.label,
      type: s.type,
      status: 'idle',
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      running: 0,
      durationMs: 0,
      lastRunAt: null,
      cases: [],
      extra: {},
    };
  }
  return mods;
}

const persistedState = readJsonSafe(STATE_FILE, null);
const persistedMedia = readJsonSafe(MEDIA_INDEX_FILE, []);

const state = {
  status: 'idle',
  activeSuite: null,
  currentRunId: persistedState?.currentRunId || null,
  startedAt: persistedState?.startedAt || null,
  finishedAt: persistedState?.finishedAt || null,
  finalStatus: persistedState?.finalStatus || null,
  modules: {
    ...createInitialModules(),
    ...(persistedState?.modules || {}),
  },
  coverage: persistedState?.coverage || {
    frontendRoutesTested: [],
    backendEndpointsTested: [],
    modelsTested: [],
    rolesTested: [],
    workflowsTested: [],
    securityFindings: [],
    performanceMetrics: {},
  },
  liveBrowser: {
    browserName: 'Playwright Chromium (Desktop Visible)',
    currentUrl: '',
    currentPage: '',
    currentModule: '',
    currentTestCase: '',
    currentUserRole: '',
    currentAction: 'Idle — ready to start testing',
    status: 'idle',
    screenshotUrl: persistedState?.liveBrowser?.screenshotUrl || '',
    updatedAt: null,
    stepCount: 0,
    totalExpectedSteps: 0,
    events: [],
  },
  mediaGallery: Array.isArray(persistedMedia) ? persistedMedia : [],
  logs: persistedState?.logs?.slice(-250) || [],
};

// If server crashed while running earlier, recover to incomplete/idle safely
if (state.status === 'running' || state.status === 'paused') {
  state.status = 'idle';
  state.activeSuite = null;
}
for (const mod of Object.values(state.modules)) {
  if (mod.status === 'running') {
    mod.status = 'idle';
    mod.running = 0;
  }
}

export function getState() {
  return state;
}

export function saveState() {
  const snapshot = {
    currentRunId: state.currentRunId,
    startedAt: state.startedAt,
    finishedAt: state.finishedAt,
    finalStatus: state.finalStatus,
    modules: state.modules,
    coverage: state.coverage,
    liveBrowser: {
      screenshotUrl: state.liveBrowser.screenshotUrl,
    },
    logs: state.logs.slice(-250),
  };
  fs.writeFileSync(STATE_FILE, JSON.stringify(snapshot, null, 2));
}

export function saveMediaGallery() {
  fs.writeFileSync(MEDIA_INDEX_FILE, JSON.stringify(state.mediaGallery.slice(0, 120), null, 2));
}

export function appendLog(level, suite, message) {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ts: new Date().toISOString(),
    level,
    suite,
    message,
  };
  state.logs.push(entry);
  if (state.logs.length > 500) {
    state.logs = state.logs.slice(-500);
  }
  try {
    fs.appendFileSync(LOG_FILE, `[${entry.ts}] [${level.toUpperCase()}] [${suite}] ${message}\n`);
  } catch {
    // Ignore file append failures safely
  }
  return entry;
}

export function addMediaItem(item) {
  const record = {
    id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    testDate: new Date().toISOString(),
    browser: readConfig().headless ? 'Chromium (Headless)' : 'Chromium (Desktop Visible)',
    ...item,
  };
  state.mediaGallery = [record, ...state.mediaGallery].slice(0, 120);
  saveMediaGallery();
  return record;
}

export function clearExecutionLogs() {
  state.logs = [];
  try {
    fs.writeFileSync(LOG_FILE, '');
  } catch {
    // Ignore
  }
  saveState();
}
