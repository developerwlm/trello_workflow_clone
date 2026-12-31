import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, Square } from 'lucide-react';
import styles from './App.module.css';
import LiveBrowserView from './components/LiveBrowserView';
import {
  BugTrackerView,
  GalleryView,
  LogsView,
  ReportsView,
  SettingsView,
} from './components/OperationsViews';
import OverviewView from './components/OverviewView';
import QASidebar, { NAV_ITEMS } from './components/QASidebar';
import SuiteDetailView from './components/SuiteDetailView';

export default function App() {
  const [section, setSection] = useState('overview');
  const [wsConnected, setWsConnected] = useState(false);
  const [qaState, setQaState] = useState(null);
  const [summary, setSummary] = useState({
    totalCases: 0,
    totalExecuted: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    running: 0,
    completionPct: 0,
    passRatePct: 0,
    discoveredRoutes: 0,
    testedRoutes: 0,
    frontendCoveragePct: 0,
    discoveredEndpoints: 0,
    testedEndpoints: 0,
    backendCoveragePct: 0,
    discoveredModels: 0,
    testedModels: 0,
    databaseCoveragePct: 0,
    securityFindings: [],
    openBugs: 0,
    fixedBugs: 0,
    totalBugs: 0,
  });
  const [bugs, setBugs] = useState([]);
  const [inventories, setInventories] = useState({});
  const [config, setConfig] = useState({});
  const [toastMsg, setToastMsg] = useState('');
  const [generatingReport, setGeneratingReport] = useState(false);
  const [startingRun, setStartingRun] = useState(false);
  const startingRef = useRef(false);

  const fetchState = useCallback(async () => {
    try {
      const res = await fetch('/qa-api/state');
      const data = await res.json();
      if (data.success) {
        setQaState(data.state);
        setSummary(data.summary);
        setBugs(data.bugs || []);
        setInventories(data.inventories || {});
        setConfig(data.config || {});
      }
    } catch {
      // Initial connection retry handled by WS / interval
    }
  }, []);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const wsUrl = `${protocol}://${window.location.host}/qa-ws`;
    let socket;
    let reconnectTimer;
    let disposed = false;

    function connect() {
      if (disposed) return;
      socket = new WebSocket(wsUrl);
      socket.onopen = () => {
        if (!disposed) setWsConnected(true);
      };
      socket.onclose = () => {
        if (disposed) return;
        setWsConnected(false);
        reconnectTimer = setTimeout(connect, 2000);
      };
      socket.onmessage = (event) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.state) setQaState(msg.state);
          if (msg.summary) setSummary(msg.summary);
          if (msg.bugs) setBugs(msg.bugs);
          if (msg.inventories) setInventories(msg.inventories);
          if (msg.config) setConfig(msg.config);
          if (msg.liveBrowser) {
            setQaState((prev) => (prev ? { ...prev, liveBrowser: msg.liveBrowser } : prev));
          }
          if (msg.type === 'log' && msg.entry) {
            setQaState((prev) => {
              if (!prev) return prev;
              const existing = prev.logs || [];
              if (msg.entry.id && existing.some((item) => item.id === msg.entry.id)) {
                return prev;
              }
              return { ...prev, logs: [...existing, msg.entry].slice(-500) };
            });
          }
        } catch {
          // Ignore malformed frame
        }
      };
    }

    connect();
    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      if (socket) socket.close();
    };
  }, []);

  const isRunning = qaState?.status === 'running';
  const isPaused = qaState?.status === 'paused';
  const busy = isRunning || isPaused || startingRun;

  function showBanner(msg) {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3500);
  }

  async function runSuite(suite) {
    if (busy || startingRef.current) return;
    startingRef.current = true;
    setStartingRun(true);
    try {
      const res = await fetch(`/qa-api/run/${suite}`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        showBanner(data.message || 'Could not start test suite');
        return;
      }
      setQaState((prev) => (prev ? { ...prev, status: 'running' } : prev));
      if (suite === 'full' || suite === 'frontend') {
        setSection('live-browser');
      }
      showBanner(`Started suite: ${suite}`);
      await fetchState();
    } catch (err) {
      showBanner(err.message);
    } finally {
      startingRef.current = false;
      setStartingRun(false);
    }
  }

  async function sendControl(action) {
    await fetch(`/qa-api/control/${action}`, { method: 'POST' });
    fetchState();
  }

  async function handleSaveConfig(nextCfg) {
    const res = await fetch('/qa-api/config', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextCfg),
    });
    const data = await res.json();
    if (data.success) {
      setConfig(data.config);
      showBanner('QA settings saved');
    }
  }

  async function handleRediscover() {
    const res = await fetch('/qa-api/discover', { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      setInventories(data.inventories);
      showBanner('Re-scanned project inventories');
    }
  }

  async function handleUpdateBug(bugId, patch) {
    const res = await fetch(`/qa-api/bugs/${bugId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) fetchState();
  }

  async function handleRetestBug(bugId) {
    const res = await fetch(`/qa-api/bugs/${bugId}/retest`, { method: 'POST' });
    if (res.ok) {
      showBanner(`Retesting module for ${bugId}`);
      fetchState();
    }
  }

  async function handleClearLogs() {
    await fetch('/qa-api/logs/clear', { method: 'POST' });
    fetchState();
  }

  async function handleGenerateReports() {
    setGeneratingReport(true);
    try {
      const res = await fetch('/qa-api/reports/generate', { method: 'POST' });
      if (res.ok) showBanner('Generated latest HTML & PDF reports');
      fetchState();
    } finally {
      setGeneratingReport(false);
    }
  }

  const activeTitle = NAV_ITEMS.find((n) => n.id === section)?.label || 'Overview';

  return (
    <div className={styles.layout}>
      <QASidebar
        activeSection={section}
        onSelectSection={setSection}
        state={qaState}
        bugs={bugs}
      />

      <div className={styles.mainColumn}>
        <header className={styles.topBar}>
          <div className={styles.topLeft}>
            <h1 className={styles.pageHeading}>{activeTitle}</h1>
            <span className={styles.wsPill}>
              <span className={`${styles.wsDot} ${wsConnected ? styles.wsDotConnected : ''}`} />
              <span>{wsConnected ? 'WebSocket Live' : 'Reconnecting...'}</span>
            </span>
            <span
              className={`${styles.pill} ${
                isRunning
                  ? styles.pillRunning
                  : isPaused
                    ? styles.pillPaused
                    : qaState?.finalStatus === 'PASS'
                      ? styles.pillPASS
                      : qaState?.finalStatus === 'FAIL'
                        ? styles.pillFAIL
                        : ''
              }`}
            >
              {isRunning || isPaused ? qaState.status : qaState?.finalStatus || 'IDLE'}
            </span>
          </div>

          <div className={styles.controlsRow}>
            <button
              type="button"
              className={styles.btnPrimary}
              disabled={busy}
              onClick={() => runSuite('full')}
            >
              <Play size={14} /> START FULL TESTING
            </button>

            {isRunning && (
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => sendControl('pause')}
              >
                <Pause size={14} /> PAUSE TESTING
              </button>
            )}

            {isPaused && (
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => sendControl('resume')}
              >
                <Play size={14} /> RESUME TESTING
              </button>
            )}

            <button
              type="button"
              className={styles.btnDanger}
              disabled={!busy}
              onClick={() => sendControl('stop')}
            >
              <Square size={14} /> STOP TESTING
            </button>
          </div>
        </header>

        <div className={styles.content}>
          {toastMsg && (
            <div
              className={styles.panel}
              style={{
                padding: '10px 14px',
                background: '#eff6ff',
                borderColor: '#bfdbfe',
                color: '#1e40af',
                fontWeight: 600,
                fontSize: 13,
              }}
            >
              {toastMsg}
            </div>
          )}

          {section === 'overview' && (
            <OverviewView
              state={qaState}
              summary={summary}
              inventories={inventories}
              onRunSuite={runSuite}
              onNavigate={setSection}
              busy={busy}
            />
          )}

          {section === 'live-browser' && (
            <LiveBrowserView
              liveBrowser={qaState?.liveBrowser}
              config={config}
              onRunFrontend={() => runSuite('frontend')}
              busy={busy}
            />
          )}

          {['frontend', 'api', 'user-roles', 'database', 'integration', 'security'].includes(
            section
          ) && (
            <SuiteDetailView
              suiteId={section}
              moduleData={qaState?.modules?.[section]}
              inventories={inventories}
              onRunSuite={runSuite}
              busy={busy}
            />
          )}

          {section === 'gallery' && <GalleryView mediaGallery={qaState?.mediaGallery || []} />}

          {section === 'bugs' && (
            <BugTrackerView
              bugs={bugs}
              onUpdateBug={handleUpdateBug}
              onRetestBug={handleRetestBug}
              busy={busy}
            />
          )}

          {section === 'logs' && (
            <LogsView logs={qaState?.logs || []} onClearLogs={handleClearLogs} />
          )}

          {section === 'reports' && (
            <ReportsView
              onGenerateReports={handleGenerateReports}
              generating={generatingReport}
            />
          )}

          {section === 'settings' && (
            <SettingsView
              config={config}
              onSaveConfig={handleSaveConfig}
              onRediscover={handleRediscover}
            />
          )}
        </div>
      </div>
    </div>
  );
}
