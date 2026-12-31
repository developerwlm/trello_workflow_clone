import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from '@playwright/test';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadQaConfig() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, 'qa-config.json'), 'utf8'));
  } catch {
    return {};
  }
}

export function resolveDesktopChromiumPath() {
  const candidates = [
    path.join(
      os.homedir(),
      'AppData',
      'Local',
      'ms-playwright',
      'chromium-1259',
      'chrome-win64',
      'chrome.exe'
    ),
    path.join(
      os.homedir(),
      'AppData',
      'Local',
      'ms-playwright',
      'chromium-1248',
      'chrome-win64',
      'chrome.exe'
    ),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

const qaConfig = loadQaConfig();
const headless =
  process.env.QA_HEADLESS !== undefined
    ? process.env.QA_HEADLESS === 'true'
    : Boolean(qaConfig.headless ?? false);
const slowMo =
  process.env.QA_SLOW_MO !== undefined
    ? Number(process.env.QA_SLOW_MO)
    : Number(qaConfig.slowMo ?? 300);
const timeoutMs =
  process.env.QA_TIMEOUT_MS !== undefined
    ? Number(process.env.QA_TIMEOUT_MS)
    : Number(qaConfig.timeoutMs ?? 60000);
const baseURL = process.env.QA_FRONTEND_URL || qaConfig.frontendUrl || 'http://localhost:5173';
const executablePath = resolveDesktopChromiumPath();

export default defineConfig({
  testDir: './tests/frontend',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: timeoutMs,
  expect: {
    timeout: 12000,
  },
  reporter: [
    ['list'],
    ['json', { outputFile: path.join(__dirname, 'reports', 'playwright-raw.json') }],
  ],
  outputDir: path.join(__dirname, 'reports', 'playwright-artifacts'),
  use: {
    baseURL,
    browserName: 'chromium',
    headless,
    viewport: null,
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      slowMo: Number.isFinite(slowMo) ? slowMo : 300,
      args: ['--start-maximized'],
    },
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'retain-on-failure',
  },
});
