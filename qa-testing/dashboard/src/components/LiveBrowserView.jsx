import { Monitor, Play } from 'lucide-react';
import styles from '../App.module.css';

export default function LiveBrowserView({ liveBrowser, config, onRunFrontend, busy }) {
  const pct =
    liveBrowser?.totalExpectedSteps > 0
      ? Math.min(100, Math.round((liveBrowser.stepCount / liveBrowser.totalExpectedSteps) * 100))
      : liveBrowser?.status === 'passed'
        ? 100
        : 0;

  return (
    <div>
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2 className={styles.panelTitle}>
              <Monitor size={17} /> Live Visible Desktop Browser Stream
            </h2>
            <p className={styles.metricSub} style={{ margin: '4px 0 0' }}>
              Chromium runs locally in headed desktop mode (`headless:{' '}
              {String(Boolean(config?.headless))}`, `slowMo: {config?.slowMo ?? 300}ms`) and streams
              live WebSocket telemetry and screenshots below.
            </p>
          </div>
          <button
            type="button"
            className={styles.btnPrimary}
            disabled={busy}
            onClick={onRunFrontend}
          >
            <Play size={14} /> Run Visible Browser E2E
          </button>
        </div>

        <div className={styles.progressTrack}>
          <div className={styles.progressFill} style={{ width: `${pct}%` }} />
        </div>
        <div className={styles.metricSub} style={{ marginTop: 6 }}>
          Progress: {liveBrowser?.stepCount || 0} / {liveBrowser?.totalExpectedSteps || 0} steps (
          {pct}%)
        </div>
      </div>

      <div className={styles.liveSplit}>
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <h3 className={styles.panelTitle}>Current Browser Execution State</h3>
          </div>

          <div className={styles.kvList}>
            <div className={styles.kvKey}>Browser Name</div>
            <div className={styles.kvVal}>{liveBrowser?.browserName || 'Chromium (Headed)'}</div>

            <div className={styles.kvKey}>Execution Status</div>
            <div className={styles.kvVal}>
              <span
                className={`${styles.pill} ${
                  liveBrowser?.status === 'running'
                    ? styles.pillRunning
                    : liveBrowser?.status === 'failed'
                      ? styles.pillFailed
                      : liveBrowser?.status === 'passed'
                        ? styles.pillPassed
                        : ''
                }`}
              >
                {liveBrowser?.status || 'idle'}
              </span>
            </div>

            <div className={styles.kvKey}>Current URL</div>
            <div className={styles.kvVal}>{liveBrowser?.currentUrl || config?.frontendUrl || '—'}</div>

            <div className={styles.kvKey}>Application Page</div>
            <div className={styles.kvVal}>{liveBrowser?.currentPage || '—'}</div>

            <div className={styles.kvKey}>Test Module</div>
            <div className={styles.kvVal}>{liveBrowser?.currentModule || '—'}</div>

            <div className={styles.kvKey}>Test Case</div>
            <div className={styles.kvVal}>{liveBrowser?.currentTestCase || '—'}</div>

            <div className={styles.kvKey}>User Role</div>
            <div className={styles.kvVal}>{liveBrowser?.currentUserRole || '—'}</div>

            <div className={styles.kvKey}>Current Action</div>
            <div className={styles.kvVal}>{liveBrowser?.currentAction || 'Idle'}</div>

            <div className={styles.kvKey}>Last Update</div>
            <div className={styles.kvVal}>
              {liveBrowser?.updatedAt ? new Date(liveBrowser.updatedAt).toLocaleTimeString() : '—'}
            </div>
          </div>

          <h3 className={styles.panelTitle} style={{ marginTop: 20, marginBottom: 8 }}>
            Live WebSocket Event Stream
          </h3>
          <div className={styles.logPre} style={{ maxHeight: 260 }}>
            {(liveBrowser?.events || []).length === 0 ? (
              <span style={{ color: '#64748b' }}>Waiting for Playwright WebSocket events...</span>
            ) : (
              liveBrowser.events.map((ev) => (
                <div key={ev.id}>
                  [{new Date(ev.ts).toLocaleTimeString()}] [{ev.eventType}] {ev.action}
                  {ev.role ? ` · role=${ev.role}` : ''}
                </div>
              ))
            )}
          </div>
        </div>

        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <h3 className={styles.panelTitle}>Live Viewport Mirror</h3>
            <span className={styles.metricSub}>
              Also visible natively in the desktop Chromium window
            </span>
          </div>
          <div className={styles.screenshotFrame}>
            {liveBrowser?.screenshotUrl ? (
              <img src={liveBrowser.screenshotUrl} alt="Live automated browser viewport" />
            ) : (
              <div style={{ padding: 32, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
                No live frame captured yet. Launch <strong>START FULL TESTING</strong> or{' '}
                <strong>Run Visible Browser E2E</strong> to stream frames here while Chromium
                executes on desktop.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
