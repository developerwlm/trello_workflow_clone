import fs from 'fs';
import path from 'path';
import { chromium } from 'playwright';
import { resolveDesktopChromiumPath } from '../playwright.config.js';
import { getBugs } from './bugTracker.js';
import { DIRS, getState, readConfig, readInventories } from './stateStore.js';

function escapeHtml(val = '') {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function computeSummaryMetrics() {
  const state = getState();
  const inventories = readInventories();
  const bugs = getBugs();
  const modules = Object.values(state.modules);

  const totalExecuted = modules.reduce((sum, m) => sum + m.passed + m.failed, 0);
  const passed = modules.reduce((sum, m) => sum + m.passed, 0);
  const failed = modules.reduce((sum, m) => sum + m.failed, 0);
  const skipped = modules.reduce((sum, m) => sum + m.skipped, 0);
  const running = modules.reduce((sum, m) => sum + m.running, 0);
  const totalCases = modules.reduce((sum, m) => sum + Math.max(m.total, m.passed + m.failed + m.skipped), 0);

  const discoveredRoutes = inventories.frontend?.routes?.length || 0;
  const testedRoutes = state.coverage?.frontendRoutesTested?.length || 0;
  const discoveredEndpoints = inventories.backend?.totalEndpoints || 0;
  const testedEndpoints = state.coverage?.backendEndpointsTested?.length || 0;
  const discoveredModels = inventories.database?.totalModels || 0;
  const testedModels = state.coverage?.modelsTested?.length || 0;

  return {
    totalCases,
    totalExecuted,
    passed,
    failed,
    skipped,
    running,
    completionPct: totalCases > 0 ? Math.round((totalExecuted / totalCases) * 100) : 0,
    passRatePct: totalExecuted > 0 ? Math.round((passed / totalExecuted) * 100) : 0,
    discoveredRoutes,
    testedRoutes,
    frontendCoveragePct:
      discoveredRoutes > 0 ? Math.min(100, Math.round((testedRoutes / discoveredRoutes) * 100)) : 0,
    discoveredEndpoints,
    testedEndpoints,
    backendCoveragePct:
      discoveredEndpoints > 0
        ? Math.min(100, Math.round((testedEndpoints / discoveredEndpoints) * 100))
        : 0,
    discoveredModels,
    testedModels,
    databaseCoveragePct:
      discoveredModels > 0 ? Math.min(100, Math.round((testedModels / discoveredModels) * 100)) : 0,
    securityFindings: state.coverage?.securityFindings || [],
    openBugs: bugs.filter((b) => b.fixStatus === 'Open').length,
    fixedBugs: bugs.filter((b) => b.fixStatus === 'Fixed' || b.fixStatus === 'Closed').length,
    totalBugs: bugs.length,
  };
}

export function generateHtmlReport() {
  const state = getState();
  const config = readConfig();
  const inventories = readInventories();
  const bugs = getBugs();
  const summary = computeSummaryMetrics();
  const modules = Object.values(state.modules);

  const statusLabel = state.finalStatus || (summary.failed > 0 ? 'FAIL' : summary.totalExecuted > 0 ? 'PASS' : 'INCOMPLETE');
  const statusColor =
    statusLabel === 'PASS'
      ? '#15803d'
      : statusLabel === 'PASS WITH WARNINGS'
        ? '#b45309'
        : statusLabel === 'FAIL'
          ? '#b91c1c'
          : '#475569';

  const moduleRows = modules
    .map(
      (m) => `
      <tr>
        <td><strong>${escapeHtml(m.label)}</strong><br><span class="muted">${escapeHtml(m.id)}</span></td>
        <td><span class="pill pill-${escapeHtml(m.status)}">${escapeHtml(m.status)}</span></td>
        <td>${m.total}</td>
        <td style="color:#15803d;font-weight:600;">${m.passed}</td>
        <td style="color:#b91c1c;font-weight:600;">${m.failed}</td>
        <td>${m.skipped}</td>
        <td>${m.durationMs ? `${(m.durationMs / 1000).toFixed(2)}s` : '—'}</td>
      </tr>`
    )
    .join('');

  const allCasesHtml = modules
    .flatMap((m) =>
      (m.cases || []).map(
        (c) => `
        <tr>
          <td>${escapeHtml(m.label)}</td>
          <td>${escapeHtml(c.title)}</td>
          <td><span class="pill pill-${escapeHtml(c.status)}">${escapeHtml(c.status)}</span></td>
          <td>${c.durationMs ? `${c.durationMs} ms` : '—'}</td>
          <td class="err-cell">${escapeHtml(c.error || '')}</td>
        </tr>`
      )
    )
    .join('');

  const bugsHtml = bugs.length
    ? bugs
        .map(
          (b) => `
          <tr>
            <td><strong>${escapeHtml(b.id)}</strong></td>
            <td>${escapeHtml(b.severity)}</td>
            <td>${escapeHtml(b.affectedModule)}</td>
            <td>${escapeHtml(b.title)}<br><span class="muted">${escapeHtml(b.description)}</span></td>
            <td>${escapeHtml(b.fixStatus)} / ${escapeHtml(b.retestStatus)}</td>
          </tr>`
        )
        .join('')
    : '<tr><td colspan="5" class="muted">No bugs recorded in bug tracker.</td></tr>';

  const securityHtml = (summary.securityFindings || []).length
    ? summary.securityFindings
        .map(
          (f) => `<li><strong>[${escapeHtml(f.severity || 'INFO')}]</strong> ${escapeHtml(f.title)} — ${escapeHtml(f.details)}</li>`
        )
        .join('')
    : '<li>All executed automated security checks passed without high-severity findings.</li>';

  const logsHtml = state.logs
    .slice(-80)
    .map((l) => `[${escapeHtml(l.ts)}] [${escapeHtml(l.level.toUpperCase())}] [${escapeHtml(l.suite)}] ${escapeHtml(l.message)}`)
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>TaskBoard MERN — QA Automation Report</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 32px; background: #ffffff; line-height: 1.5; }
    h1, h2, h3 { margin: 0 0 12px; color: #0f172a; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 18px; margin-bottom: 24px; }
    .status-badge { display: inline-block; padding: 6px 14px; border-radius: 6px; color: #fff; font-weight: 700; font-size: 14px; background: ${statusColor}; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
    .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; background: #f8fafc; }
    .card-label { font-size: 12px; color: #475569; font-weight: 600; text-transform: uppercase; }
    .card-value { font-size: 24px; font-weight: 700; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 26px; font-size: 13px; }
    th, td { border: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #f1f5f9; font-weight: 700; color: #334155; }
    .muted { color: #64748b; font-size: 12px; }
    .err-cell { color: #b91c1c; max-width: 300px; word-break: break-word; }
    .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; text-transform: uppercase; background: #e2e8f0; color: #334155; }
    .pill-passed { background: #dcfce7; color: #166534; }
    .pill-failed { background: #fee2e2; color: #991b1b; }
    .pill-skipped { background: #fef3c7; color: #92400e; }
    pre { background: #f8fafc; border: 1px solid #e2e8f0; padding: 12px; border-radius: 6px; font-size: 11.5px; overflow-x: auto; white-space: pre-wrap; }
    @media print { body { padding: 16px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>TaskBoard MERN Stack — End-to-End QA Report</h1>
      <div class="muted">Generated: ${escapeHtml(new Date().toISOString())} | Frontend: ${escapeHtml(config.frontendUrl)} | Test DB: ${escapeHtml(config.testMongoUri)}</div>
    </div>
    <div><span class="status-badge">${escapeHtml(statusLabel)}</span></div>
  </div>

  <div class="grid">
    <div class="card"><div class="card-label">Tests Executed / Passed</div><div class="card-value">${summary.passed} / ${summary.totalExecuted}</div></div>
    <div class="card"><div class="card-label">Failed / Skipped</div><div class="card-value">${summary.failed} / ${summary.skipped}</div></div>
    <div class="card"><div class="card-label">Frontend Routes Tested</div><div class="card-value">${summary.testedRoutes} / ${summary.discoveredRoutes} (${summary.frontendCoveragePct}%)</div></div>
    <div class="card"><div class="card-label">API Endpoints Tested</div><div class="card-value">${summary.testedEndpoints} / ${summary.discoveredEndpoints} (${summary.backendCoveragePct}%)</div></div>
  </div>

  <h2>Discovered Architecture Inventory</h2>
  <p class="muted">Routes: ${summary.discoveredRoutes} · Pages: ${inventories.frontend?.pages?.length || 0} · Components: ${inventories.frontend?.components?.length || 0} · Express Endpoints: ${summary.discoveredEndpoints} · MongoDB Models: ${summary.discoveredModels} · Roles: ${inventories.roles?.roles?.length || 0} · Workflows: ${inventories.workflows?.workflows?.length || 0}</p>

  <h2>Suite Execution Summary</h2>
  <table>
    <thead><tr><th>Suite</th><th>Status</th><th>Total</th><th>Passed</th><th>Failed</th><th>Skipped</th><th>Duration</th></tr></thead>
    <tbody>${moduleRows}</tbody>
  </table>

  <h2>All Executed Test Cases</h2>
  <table>
    <thead><tr><th>Suite</th><th>Test Case</th><th>Status</th><th>Duration</th><th>Failure / Details</th></tr></thead>
    <tbody>${allCasesHtml || '<tr><td colspan="5" class="muted">No test cases executed yet.</td></tr>'}</tbody>
  </table>

  <h2>Security & Dependency Findings</h2>
  <ul>${securityHtml}</ul>

  <h2>Bug Tracker Summary (${bugs.length} total · ${summary.openBugs} open · ${summary.fixedBugs} fixed)</h2>
  <table>
    <thead><tr><th>ID</th><th>Severity</th><th>Module</th><th>Title & Description</th><th>Fix / Retest Status</th></tr></thead>
    <tbody>${bugsHtml}</tbody>
  </table>

  <h2>Screenshots & Video Evidence (${state.mediaGallery.length} captured)</h2>
  <p class="muted">${state.mediaGallery.slice(0, 20).map((m) => `${escapeHtml(m.testName || m.title || 'Capture')} (${escapeHtml(m.fileUrl || '')})`).join(' · ') || 'No failure screenshots or videos recorded.'}</p>

  <h2>Recent Execution Logs</h2>
  <pre>${logsHtml || 'No logs recorded.'}</pre>
</body>
</html>`;

  const htmlPath = path.join(DIRS.reports, 'latest-report.html');
  fs.writeFileSync(htmlPath, html, 'utf8');
  return htmlPath;
}

export async function generatePdfReport() {
  const htmlPath = generateHtmlReport();
  const pdfPath = path.join(DIRS.reports, 'latest-report.pdf');
  const executablePath = resolveDesktopChromiumPath();

  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });

  try {
    const page = await browser.newPage();
    await page.setContent(fs.readFileSync(htmlPath, 'utf8'), { waitUntil: 'load' });
    await page.pdf({
      path: pdfPath,
      format: 'A4',
      printBackground: true,
      margin: { top: '14mm', bottom: '14mm', left: '12mm', right: '12mm' },
    });
  } finally {
    await browser.close();
  }

  return pdfPath;
}
