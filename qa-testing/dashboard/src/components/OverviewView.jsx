import { Activity, Play, ShieldAlert } from 'lucide-react';
import styles from '../App.module.css';

function StatusPill({ status }) {
  const cls =
    status === 'passed' || status === 'PASS'
      ? styles.pillPassed
      : status === 'failed' || status === 'FAIL'
        ? styles.pillFailed
        : status === 'running'
          ? styles.pillRunning
          : status === 'warning' || status === 'paused' || status === 'skipped'
            ? styles.pillWarning
            : '';

  return <span className={`${styles.pill} ${cls}`}>{status || 'idle'}</span>;
}

export default function OverviewView({
  state,
  summary,
  inventories,
  onRunSuite,
  onNavigate,
  busy,
}) {
  const modules = Object.values(state?.modules || {});
  const recentLogs = (state?.logs || []).slice(-10).reverse();

  return (
    <div>
      <div className={styles.metricsGrid}>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Total Test Cases</div>
          <div className={styles.metricValue}>{summary.totalCases}</div>
          <div className={styles.metricSub}>Executed: {summary.totalExecuted}</div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Passed Tests</div>
          <div className={styles.metricValue} style={{ color: '#15803d' }}>
            {summary.passed}
          </div>
          <div className={styles.metricSub}>Pass rate: {summary.passRatePct}%</div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Failed / Skipped</div>
          <div className={styles.metricValue} style={{ color: summary.failed > 0 ? '#b91c1c' : '#0f172a' }}>
            {summary.failed} / {summary.skipped}
          </div>
          <div className={styles.metricSub}>Running now: {summary.running}</div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Overall Completion</div>
          <div className={styles.metricValue}>{summary.completionPct}%</div>
          <div className={styles.progressTrack}>
            <div className={styles.progressFill} style={{ width: `${summary.completionPct}%` }} />
          </div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Frontend Coverage</div>
          <div className={styles.metricValue}>{summary.frontendCoveragePct}%</div>
          <div className={styles.metricSub}>
            {summary.testedRoutes} / {summary.discoveredRoutes} routes tested
          </div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Backend API Coverage</div>
          <div className={styles.metricValue}>{summary.backendCoveragePct}%</div>
          <div className={styles.metricSub}>
            {summary.testedEndpoints} / {summary.discoveredEndpoints} endpoints verified
          </div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Database Coverage</div>
          <div className={styles.metricValue}>{summary.databaseCoveragePct}%</div>
          <div className={styles.metricSub}>
            {summary.testedModels} / {summary.discoveredModels} models validated
          </div>
        </div>
        <div className={styles.metricCard}>
          <div className={styles.metricLabel}>Security Findings</div>
          <div className={styles.metricValue}>
            {(summary.securityFindings || []).filter((f) => f.severity === 'HIGH').length}
          </div>
          <div className={styles.metricSub}>
            {(summary.securityFindings || []).length} checks recorded
          </div>
        </div>
      </div>

      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <h2 className={styles.panelTitle}>Test Suites &amp; Individual Controls</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className={styles.metricSub}>
              Discovered: {inventories.frontend?.pages?.length || 0} pages,{' '}
              {inventories.frontend?.components?.length || 0} components,{' '}
              {inventories.backend?.totalEndpoints || 0} APIs,{' '}
              {inventories.database?.totalModels || 0} DB models,{' '}
              {inventories.roles?.roles?.length || 0} roles,{' '}
              {inventories.workflows?.workflows?.length || 0} workflows
            </span>
          </div>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Suite Module</th>
                <th>Runner</th>
                <th>Status</th>
                <th>Total</th>
                <th>Passed</th>
                <th>Failed</th>
                <th>Skipped</th>
                <th>Duration</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {modules.map((m) => (
                <tr key={m.id}>
                  <td>
                    <strong>{m.label}</strong>
                  </td>
                  <td>{m.type}</td>
                  <td>
                    <StatusPill status={m.status} />
                  </td>
                  <td>{m.total}</td>
                  <td style={{ color: '#15803d', fontWeight: 700 }}>{m.passed}</td>
                  <td style={{ color: m.failed > 0 ? '#b91c1c' : '#64748b', fontWeight: 700 }}>
                    {m.failed}
                  </td>
                  <td>{m.skipped}</td>
                  <td>{m.durationMs ? `${(m.durationMs / 1000).toFixed(2)}s` : '—'}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                        disabled={busy}
                        onClick={() => onRunSuite(m.id)}
                      >
                        <Play size={12} /> Run
                      </button>
                      {['frontend', 'api', 'user-roles', 'database', 'integration', 'security'].includes(
                        m.id
                      ) && (
                        <button
                          type="button"
                          className={styles.btnSecondary}
                          style={{ height: 30, padding: '0 10px', fontSize: 12 }}
                          onClick={() => onNavigate(m.id)}
                        >
                          Details
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.liveSplit}>
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>
              <Activity size={16} /> Recent Test Activity
            </h2>
          </div>
          {recentLogs.length === 0 ? (
            <p className={styles.metricSub}>
              No test executions yet. Click <strong>START FULL TESTING</strong> above to run all
              suites and launch the visible Chromium browser.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {recentLogs.map((l) => (
                <div
                  key={l.id}
                  style={{
                    fontSize: 12.5,
                    paddingBottom: 6,
                    borderBottom: '1px solid #f1f5f9',
                  }}
                >
                  <span style={{ color: '#64748b', marginRight: 8 }}>
                    {new Date(l.ts).toLocaleTimeString()}
                  </span>
                  <StatusPill status={l.level} />{' '}
                  <strong style={{ marginLeft: 4 }}>[{l.suite}]</strong> {l.message}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <h2 className={styles.panelTitle}>
              <ShieldAlert size={16} /> Security &amp; Open Issues Summary
            </h2>
          </div>
          <p className={styles.metricSub}>
            Open Bugs: <strong>{summary.openBugs}</strong> · Fixed Bugs:{' '}
            <strong>{summary.fixedBugs}</strong> · Final Validation Status:{' '}
            <StatusPill status={state?.finalStatus || 'INCOMPLETE'} />
          </p>
          <ul style={{ paddingLeft: 18, fontSize: 13, color: '#334155', margin: '10px 0 0' }}>
            {(summary.securityFindings || []).length === 0 ? (
              <li>Run the Security Testing suite to inspect JWT, IDOR, NoSQLi, headers, and npm audit.</li>
            ) : (
              summary.securityFindings.slice(0, 8).map((f, idx) => (
                <li key={idx} style={{ marginBottom: 4 }}>
                  <strong>[{f.severity}]</strong> {f.title} — {f.details}
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
