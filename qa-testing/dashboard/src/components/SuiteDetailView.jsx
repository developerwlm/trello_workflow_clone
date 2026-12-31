import { Play } from 'lucide-react';
import styles from '../App.module.css';

export default function SuiteDetailView({
  suiteId,
  moduleData,
  inventories,
  onRunSuite,
  busy,
}) {
  const cases = moduleData?.cases || [];

  function renderInventoryTable() {
    if (suiteId === 'frontend') {
      const fe = inventories.frontend || {};
      return (
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <h3 className={styles.panelTitle}>
              Discovered Frontend Inventory ({fe.routes?.length || 0} routes,{' '}
              {fe.pages?.length || 0} pages, {fe.components?.length || 0} components)
            </h3>
            <span className={styles.metricSub}>
              Forms: {fe.interactiveElements?.forms || 0} · Buttons:{' '}
              {fe.interactiveElements?.buttons || 0} · Modals:{' '}
              {fe.interactiveElements?.modalsOrDialogs || 0}
            </span>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Route</th>
                  <th>Capabilities Discovered</th>
                </tr>
              </thead>
              <tbody>
                {(fe.routes || []).map((r) => (
                  <tr key={r}>
                    <td>
                      <code>{r}</code>
                    </td>
                    <td>{(fe.discoveredCapabilities || []).join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (suiteId === 'api') {
      const eps = inventories.backend?.endpoints || [];
      return (
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <h3 className={styles.panelTitle}>
              Discovered Express Endpoints ({eps.length})
            </h3>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Method</th>
                  <th>Endpoint Path</th>
                  <th>Auth</th>
                  <th>Middleware</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {eps.map((ep, idx) => (
                  <tr key={`${ep.method}:${ep.path}:${idx}`}>
                    <td>
                      <strong>{ep.method}</strong>
                    </td>
                    <td>
                      <code>{ep.path}</code>
                    </td>
                    <td>{ep.authRequired ? 'Required' : 'Public'}</td>
                    <td>{(ep.middleware || []).join(', ') || '—'}</td>
                    <td>{ep.sourceFile}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (suiteId === 'database') {
      const models = inventories.database?.models || [];
      return (
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <h3 className={styles.panelTitle}>Discovered MongoDB Models ({models.length})</h3>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Model</th>
                  <th>References</th>
                  <th>Indexes</th>
                  <th>Unique</th>
                </tr>
              </thead>
              <tbody>
                {models.map((m) => (
                  <tr key={m.model}>
                    <td>
                      <strong>{m.model}</strong>
                    </td>
                    <td>{(m.references || []).join(', ') || '—'}</td>
                    <td>{(m.indexes || []).join(' | ') || 'Default _id'}</td>
                    <td>{m.hasUniqueConstraints ? 'Yes' : 'No'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (suiteId === 'user-roles') {
      const roles = inventories.roles?.roles || [];
      return (
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <h3 className={styles.panelTitle}>Discovered Roles &amp; Permissions ({roles.length})</h3>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Scope</th>
                  <th>Allowed Permissions</th>
                  <th>Backend Restrictions</th>
                </tr>
              </thead>
              <tbody>
                {roles.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.label}</strong>
                    </td>
                    <td>{r.scope}</td>
                    <td>{(r.permissions || []).join('; ')}</td>
                    <td>{(r.restrictions || []).join('; ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (suiteId === 'integration') {
      const wfs = inventories.workflows?.workflows || [];
      return (
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <h3 className={styles.panelTitle}>Discovered End-to-End Workflows ({wfs.length})</h3>
          </div>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Workflow</th>
                  <th>Integrated Layers</th>
                </tr>
              </thead>
              <tbody>
                {wfs.map((w) => (
                  <tr key={w.id}>
                    <td>
                      <strong>{w.id}</strong>
                    </td>
                    <td>{w.name}</td>
                    <td>{(w.layers || []).join(' → ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    return null;
  }

  return (
    <div>
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <div>
            <h2 className={styles.panelTitle}>{moduleData?.label || suiteId}</h2>
            <p className={styles.metricSub} style={{ margin: '4px 0 0' }}>
              Status: <strong>{moduleData?.status || 'idle'}</strong> · Total:{' '}
              {moduleData?.total || 0} · Passed: {moduleData?.passed || 0} · Failed:{' '}
              {moduleData?.failed || 0}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={styles.btnPrimary}
              disabled={busy}
              onClick={() => onRunSuite(suiteId)}
            >
              <Play size={14} /> Run {moduleData?.label}
            </button>
            {suiteId === 'api' && (
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={busy}
                onClick={() => onRunSuite('backend')}
              >
                <Play size={14} /> Run Backend Logic Suite
              </button>
            )}
            {suiteId === 'integration' && (
              <button
                type="button"
                className={styles.btnSecondary}
                disabled={busy}
                onClick={() => onRunSuite('regression')}
              >
                <Play size={14} /> Run Regression Suite
              </button>
            )}
          </div>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Test Case</th>
                <th>Status</th>
                <th>Duration</th>
                <th>Error / Notes</th>
              </tr>
            </thead>
            <tbody>
              {cases.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ color: '#64748b' }}>
                    No executed results yet for this module. Click the Run button above.
                  </td>
                </tr>
              ) : (
                cases.map((c) => (
                  <tr key={c.id}>
                    <td>{c.title}</td>
                    <td>
                      <span
                        className={`${styles.pill} ${
                          c.status === 'passed'
                            ? styles.pillPassed
                            : c.status === 'failed'
                              ? styles.pillFailed
                              : styles.pillWarning
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td>{c.durationMs ? `${c.durationMs} ms` : '—'}</td>
                    <td style={{ color: '#b91c1c', fontSize: 12 }}>{c.error || '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {renderInventoryTable()}
    </div>
  );
}
