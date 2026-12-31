import fs from 'fs';
import path from 'path';
import { DIRS, readJsonSafe } from './stateStore.js';

const BUGS_FILE = path.join(DIRS.reports, 'bugs.json');

let bugs = readJsonSafe(BUGS_FILE, []);
if (!Array.isArray(bugs)) bugs = [];

function saveBugs() {
  fs.writeFileSync(BUGS_FILE, JSON.stringify(bugs, null, 2));
}

export function getBugs() {
  return bugs;
}

export function recordBugFromFailure({
  suiteId,
  testTitle,
  errorMessage,
  affectedModule,
  endpointOrPage = '',
  screenshotUrl = '',
  consoleErrors = [],
  networkErrors = [],
  severity = 'High',
}) {
  const existing = bugs.find(
    (b) => b.suiteId === suiteId && b.testTitle === testTitle && b.fixStatus !== 'Closed'
  );

  const now = new Date().toISOString();
  const shortErr = String(errorMessage || 'Assertion failed').split('\n').slice(0, 4).join(' ');

  if (existing) {
    existing.description = shortErr;
    existing.endpointOrPage = endpointOrPage || existing.endpointOrPage;
    existing.screenshotUrl = screenshotUrl || existing.screenshotUrl;
    existing.consoleErrors = consoleErrors;
    existing.networkErrors = networkErrors;
    existing.retestStatus = 'Failed';
    existing.fixStatus = 'Open';
    existing.updatedAt = now;
    saveBugs();
    return existing;
  }

  const nextNum = bugs.length + 1;
  const newBug = {
    id: `BUG-${String(nextNum).padStart(3, '0')}`,
    title: testTitle,
    description: shortErr,
    severity,
    affectedModule: affectedModule || suiteId,
    suiteId,
    testTitle,
    endpointOrPage,
    reproductionSteps: [
      `Run QA suite "${suiteId}"`,
      `Execute test case "${testTitle}"`,
      endpointOrPage ? `Target: ${endpointOrPage}` : 'Inspect assertion failure details',
    ],
    screenshotUrl,
    consoleErrors,
    networkErrors,
    rootCause: shortErr,
    fixStatus: 'Open',
    retestStatus: 'Pending',
    createdAt: now,
    updatedAt: now,
  };

  bugs = [newBug, ...bugs];
  saveBugs();
  return newBug;
}

export function markSuiteBugsRetested(suiteId, passedTestTitles) {
  const passedSet = new Set(passedTestTitles);
  const now = new Date().toISOString();
  let changed = false;

  for (const bug of bugs) {
    if (bug.suiteId === suiteId && passedSet.has(bug.testTitle) && bug.retestStatus !== 'Retest Passed') {
      bug.retestStatus = 'Retest Passed';
      if (bug.fixStatus === 'Open') {
        bug.fixStatus = 'Fixed';
      }
      bug.updatedAt = now;
      changed = true;
    }
  }

  if (changed) saveBugs();
}

export function updateBug(bugId, patch) {
  const bug = bugs.find((b) => b.id === bugId);
  if (!bug) return null;

  for (const field of ['fixStatus', 'retestStatus', 'rootCause', 'severity']) {
    if (typeof patch[field] === 'string') {
      bug[field] = patch[field];
    }
  }
  bug.updatedAt = new Date().toISOString();
  saveBugs();
  return bug;
}
