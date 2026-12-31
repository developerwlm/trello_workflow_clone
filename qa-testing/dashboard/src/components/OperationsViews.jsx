import { useState } from 'react';
import { Download, FileText, RefreshCw, RotateCw, Trash2 } from 'lucide-react';
import styles from '../App.module.css';

export function GalleryView({ mediaGallery = [] }) {
  const [filter, setFilter] = useState('all');
  const visible = mediaGallery.filter((m) => (filter === 'all' ? true : m.kind === filter));

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>
          Screenshot &amp; Video Gallery ({mediaGallery.length})
        </h2>
        <select
          className={styles.select}
          aria-label="Filter media type"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">All Captures</option>
          <option value="screenshot">Screenshots</option>
          <option value="video">Failure Videos</option>
          <option value="trace">Playwright Traces</option>
        </select>
      </div>

      {visible.length === 0 ? (
        <p className={styles.metricSub}>
          No screenshots or failure videos captured yet. Playwright records screenshots and video
          automatically on test failure and at key E2E verification checkpoints.
        </p>
      ) : (
        <div className={styles.galleryGrid}>
          {visible.map((item) => (
            <div key={item.id} className={styles.mediaCard}>
              <div className={styles.mediaPreview}>
                {item.kind === 'video' ? (
                  <video src={item.fileUrl} controls />
                ) : item.kind === 'screenshot' ? (
                  <img src={item.fileUrl} alt={item.testName} />
                ) : (
                  <a href={item.traceUrl} download className={styles.btnSecondary}>
                    Download Trace (.zip)
                  </a>
                )}
              </div>
              <div className={styles.mediaMeta}>
                <div style={{ fontWeight: 700, color: '#0f172a' }}>{item.testName}</div>
                <div className={styles.metricSub}>
                  {item.browser} · {new Date(item.testDate).toLocaleString()}
                </div>
                {item.userRole && <div className={styles.metricSub}>Role: {item.userRole}</div>}
                {item.pageUrl && <div className={styles.metricSub}>URL: {item.pageUrl}</div>}
                {item.failureDesc && (
                  <div style={{ color: '#b91c1c', marginTop: 4 }}>{item.failureDesc}</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function BugTrackerView({ bugs = [], onUpdateBug, onRetestBug, busy }) {
  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>Automated Bug Tracker ({bugs.length})</h2>
      </div>

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Bug ID</th>
              <th>Title &amp; Root Cause</th>
              <th>Severity</th>
              <th>Module</th>
              <th>Evidence</th>
              <th>Fix Status</th>
              <th>Retest</th>
            </tr>
          </thead>
          <tbody>
            {bugs.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ color: '#64748b' }}>
                  Zero bugs recorded. Failed assertions in any suite automatically create tracked
                  bug tickets here.
                </td>
              </tr>
            ) : (
              bugs.map((bug) => (
                <tr key={bug.id}>
                  <td>
                    <strong>{bug.id}</strong>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{bug.title}</div>
                    <div className={styles.metricSub}>{bug.description}</div>
                  </td>
                  <td>{bug.severity}</td>
                  <td>{bug.affectedModule}</td>
                  <td>
                    {bug.screenshotUrl ? (
                      <a href={bug.screenshotUrl} target="_blank" rel="noreferrer">
                        View Screenshot
                      </a>
                    ) : (
                      'Text log'
                    )}
                  </td>
                  <td>
                    <select
                      className={styles.select}
                      style={{ height: 30 }}
                      value={bug.fixStatus}
                      onChange={(e) => onUpdateBug(bug.id, { fixStatus: e.target.value })}
                    >
                      <option value="Open">Open</option>
                      <option value="Investigating">Investigating</option>
                      <option value="Fixed">Fixed</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className={styles.pill}>{bug.retestStatus}</span>
                      <button
                        type="button"
                        className={styles.btnSecondary}
                        style={{ height: 28, padding: '0 8px', fontSize: 12 }}
                        disabled={busy}
                        onClick={() => onRetestBug(bug.id)}
                      >
                        <RotateCw size={12} /> Retest
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function LogsView({ logs = [], onClearLogs }) {
  const [level, setLevel] = useState('all');
  const [query, setQuery] = useState('');

  const filtered = logs.filter((l) => {
    if (level !== 'all' && l.level !== level) return false;
    if (query.trim() && !l.message.toLowerCase().includes(query.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>Execution Logs ({filtered.length})</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            type="search"
            className={styles.input}
            placeholder="Filter logs..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select className={styles.select} value={level} onChange={(e) => setLevel(e.target.value)}>
            <option value="all">All Levels</option>
            <option value="info">Info</option>
            <option value="warn">Warn</option>
            <option value="error">Error</option>
          </select>
          <button type="button" className={styles.btnSecondary} onClick={onClearLogs}>
            <Trash2 size={14} /> Clear
          </button>
        </div>
      </div>

      <div className={styles.logPre}>
        {filtered.length === 0
          ? 'No log entries matching current filter.'
          : filtered.map((l) => (
              <div
                key={l.id}
                style={{
                  color: l.level === 'error' ? '#b91c1c' : l.level === 'warn' ? '#b45309' : '#0f172a',
                }}
              >
                [{new Date(l.ts).toLocaleTimeString()}] [{l.level.toUpperCase()}] [{l.suite}]{' '}
                {l.message}
              </div>
            ))}
      </div>
    </div>
  );
}

export function ReportsView({ onGenerateReports, generating }) {
  const [refreshKey, setRefreshKey] = useState(0);

  async function handleGenerate() {
    await onGenerateReports();
    setRefreshKey((k) => k + 1);
  }

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>
          <FileText size={17} /> Automated HTML &amp; PDF Test Reports
        </h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={styles.btnPrimary}
            disabled={generating}
            onClick={handleGenerate}
          >
            <RefreshCw size={14} /> {generating ? 'Generating...' : 'Generate HTML & PDF Report'}
          </button>
          <a
            href="/qa-api/reports/html"
            download="taskboard-qa-report.html"
            className={styles.btnSecondary}
            style={{ textDecoration: 'none' }}
          >
            <Download size={14} /> Export HTML
          </a>
          <a
            href="/qa-api/reports/pdf"
            download="taskboard-qa-report.pdf"
            className={styles.btnSecondary}
            style={{ textDecoration: 'none' }}
          >
            <Download size={14} /> Export PDF
          </a>
        </div>
      </div>

      <iframe
        key={refreshKey}
        title="TaskBoard QA Report Preview"
        src={`/qa-api/reports/html?v=${refreshKey}`}
        style={{
          width: '100%',
          height: 620,
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          background: '#ffffff',
        }}
      />
    </div>
  );
}

export function SettingsView({ config, onSaveConfig, onRediscover }) {
  const [form, setForm] = useState(config || {});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveConfig({
        ...form,
        slowMo: Number(form.slowMo ?? 300),
        timeoutMs: Number(form.timeoutMs ?? 60000),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>QA Runner &amp; Environment Settings</h2>
        <button type="button" className={styles.btnSecondary} onClick={onRediscover}>
          <RefreshCw size={14} /> Re-scan Project Inventory
        </button>
      </div>

      <form onSubmit={handleSubmit}>
        <div className={styles.formGrid}>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="qa-fe-url">
              Application Frontend URL
            </label>
            <input
              id="qa-fe-url"
              className={styles.input}
              value={form.frontendUrl || ''}
              onChange={(e) => setForm((p) => ({ ...p, frontendUrl: e.target.value }))}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="qa-be-url">
              Application Backend URL
            </label>
            <input
              id="qa-be-url"
              className={styles.input}
              value={form.backendUrl || ''}
              onChange={(e) => setForm((p) => ({ ...p, backendUrl: e.target.value }))}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="qa-test-mongo">
              Isolated Test MongoDB URI
            </label>
            <input
              id="qa-test-mongo"
              className={styles.input}
              value={form.testMongoUri || ''}
              onChange={(e) => setForm((p) => ({ ...p, testMongoUri: e.target.value }))}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="qa-slowmo">
              Chromium Slow Motion (ms)
            </label>
            <input
              id="qa-slowmo"
              type="number"
              min="0"
              max="3000"
              className={styles.input}
              value={form.slowMo ?? 300}
              onChange={(e) => setForm((p) => ({ ...p, slowMo: e.target.value }))}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="qa-timeout">
              Test Timeout (ms)
            </label>
            <input
              id="qa-timeout"
              type="number"
              min="5000"
              max="300000"
              className={styles.input}
              value={form.timeoutMs ?? 60000}
              onChange={(e) => setForm((p) => ({ ...p, timeoutMs: e.target.value }))}
            />
          </div>

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="qa-headless">
              Browser Display Mode
            </label>
            <select
              id="qa-headless"
              className={styles.select}
              value={String(Boolean(form.headless))}
              onChange={(e) => setForm((p) => ({ ...p, headless: e.target.value === 'true' }))}
            >
              <option value="false">Desktop Visible Chrome (headless: false)</option>
              <option value="true">Headless Background (headless: true)</option>
            </select>
          </div>
        </div>

        <div style={{ marginTop: 18 }}>
          <button type="submit" className={styles.btnPrimary} disabled={saving}>
            {saving ? 'Saving...' : 'Save QA Configuration'}
          </button>
        </div>
      </form>
    </div>
  );
}
