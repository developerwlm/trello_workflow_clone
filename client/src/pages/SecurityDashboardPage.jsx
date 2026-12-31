import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Users,
} from 'lucide-react';
import { getApiErrorMessage } from '../api/axios';
import securityApi from '../api/securityApi';
import Navbar from '../components/Navbar';
import { useToast } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import styles from './SecurityDashboardPage.module.css';

const TABS = [
  { id: 'overview', label: 'Overview', icon: ShieldCheck },
  { id: 'data', label: 'Data & Exports', icon: Download },
  { id: 'documents', label: 'PDF Vault', icon: FileText },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'api', label: 'API & Threats', icon: Activity },
  { id: 'incidents', label: 'Incidents', icon: ShieldAlert },
  { id: 'audit', label: 'Audit Logs', icon: Lock },
];

export default function SecurityDashboardPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [overview, setOverview] = useState(null);
  const [vaultDocs, setVaultDocs] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPages, setAuditPages] = useState(1);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditOutcome, setAuditOutcome] = useState('');
  const [auditRisk, setAuditRisk] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const isSecurityAdmin = user?.securityRole === 'security_admin';

  const loadAll = useCallback(async () => {
    if (!isSecurityAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const [ov, docs, emps, incs, audit] = await Promise.all([
        securityApi.getOverview(),
        securityApi.getAdminDocuments(),
        securityApi.getEmployees(),
        securityApi.getIncidents(),
        securityApi.getAuditLogs({ page: 1, limit: 25 }),
      ]);
      setOverview(ov);
      setVaultDocs(docs);
      setEmployees(emps);
      setIncidents(incs);
      setAuditLogs(audit.logs || []);
      setAuditPage(audit.pagination?.page || 1);
      setAuditPages(audit.pagination?.pages || 1);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, 'Failed to load security console'));
    } finally {
      setLoading(false);
    }
  }, [isSecurityAdmin]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const fetchFilteredLogs = useCallback(
    async (pageNum = 1) => {
      try {
        const audit = await securityApi.getAuditLogs({
          page: pageNum,
          limit: 25,
          search: auditSearch.trim() || undefined,
          outcome: auditOutcome || undefined,
          riskLevel: auditRisk || undefined,
        });
        setAuditLogs(audit.logs || []);
        setAuditPage(audit.pagination?.page || 1);
        setAuditPages(audit.pagination?.pages || 1);
      } catch (err) {
        toast.error(getApiErrorMessage(err, 'Could not filter audit logs'));
      }
    },
    [auditSearch, auditOutcome, auditRisk, toast]
  );

  async function handleVerifyAuditChain() {
    setBusyAction(true);
    try {
      const res = await securityApi.verifyAuditChain(500);
      if (res.verified) {
        toast.success(`Audit chain verified (${res.checkedCount} entries checked, 0 breaks).`);
      } else {
        toast.error(`Audit integrity alert: ${res.brokenCount} chain discrepancies detected!`);
      }
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to verify audit hash chain'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDryRunRotation() {
    setBusyAction(true);
    try {
      const rot = await securityApi.rotateKeys({ dryRun: true });
      toast.info(
        `Dry run complete (target ${rot.targetKeyVersion}): inspected ${rot.inspectedUsers} MFA record(s), ${rot.rotatedUsers} would rotate.`
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Key rotation dry-run failed'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDocAction(docId, action) {
    setBusyAction(true);
    try {
      if (action === 'verify') {
        await securityApi.verifyDocument(docId);
        toast.success('Document verified and approved for authorized viewing.');
      } else if (action === 'integrity') {
        const res = await securityApi.verifyIntegrity(docId);
        if (res.integrity?.valid) {
          toast.success('SHA-256 and AES-256-GCM integrity verified.');
        } else {
          toast.error('Integrity verification FAILED!');
        }
      } else if (action === 'quarantine') {
        await securityApi.quarantineDocument(docId, 'Quarantined via Security Console');
        toast.info('Document moved to quarantine.');
      }
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Document security action failed'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleEmployeeAction(empId, action) {
    setBusyAction(true);
    try {
      if (action === 'suspend') {
        await securityApi.lockUser(empId, 'Suspended by Security Console', 'suspended');
        toast.info('Account suspended and sessions terminated.');
      } else if (action === 'unlock') {
        await securityApi.unlockUser(empId, 'Restored by Security Console');
        toast.success('Account restored to active status.');
      } else if (action === 'revoke') {
        await securityApi.revokeUserSessions(empId, 'Session revocation via Security Console');
        toast.info('All user refresh and access sessions revoked.');
      } else if (action === 'toggle_role') {
        const emp = employees.find((e) => e._id === empId);
        const nextRole = emp?.securityRole === 'security_admin' ? 'user' : 'security_admin';
        await securityApi.updateSecurityRole(empId, nextRole);
        toast.success(`Security role updated to ${nextRole}`);
      }
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Employee security action failed'));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleIncidentStatus(incidentId, status) {
    setBusyAction(true);
    try {
      await securityApi.updateIncident(incidentId, {
        status,
        note: `Updated via Security Console by ${user?.username || user?.email}`,
      });
      toast.success(`Incident ${incidentId} marked ${status}`);
      await loadAll();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update incident'));
    } finally {
      setBusyAction(false);
    }
  }

  if (!isSecurityAdmin) {
    return (
      <div className={styles.shell}>
        <Navbar />
        <main className={styles.main}>
          <div className={styles.deniedCard} role="alert">
            <ShieldAlert size={28} />
            <h1>Security Administrator Access Required</h1>
            <p>
              This Zero-Trust Security Console is restricted to authorized{' '}
              <code>security_admin</code> accounts. All access decisions are enforced server-side.
            </p>
          </div>
        </main>
      </div>
    );
  }

  const counts = overview?.counts || {};
  const docs = overview?.documents || {};
  const runtime = overview?.runtimeMetrics || {};
  const unresolvedRisks = overview?.unresolvedRisks || [];

  return (
    <div className={styles.shell}>
      <Navbar />
      <main className={styles.main}>
        <div className={styles.headerRow}>
          <div>
            <h1 className={styles.pageTitle}>Zero-Trust Security Console</h1>
            <p className={styles.subtitle}>
              Production Domain: <code>{overview?.productionDomain || 'taskboard.whitelabelmedia.in'}</code>{' '}
              &bull; Live telemetry, vault encryption, threat scoring &amp; audit verification
            </p>
          </div>

          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={loadAll}
            disabled={loading || busyAction}
          >
            <RefreshCw size={14} />
            <span>{loading ? 'Refreshing...' : 'Refresh telemetry'}</span>
          </button>
        </div>

        {errorMsg && (
          <div className={styles.alertBox} role="alert">
            {errorMsg}
          </div>
        )}

        {/* Explicit honest posture banner (never fake 100% secure) */}
        {overview && (
          <section
            className={`${styles.postureBanner} ${
              overview.status === 'attention_required'
                ? styles.postureDanger
                : unresolvedRisks.length > 0
                  ? styles.postureWarn
                  : styles.postureOk
            }`}
            aria-label="Security posture status"
          >
            <div className={styles.postureHead}>
              {overview.status === 'attention_required' ? (
                <ShieldAlert size={18} />
              ) : unresolvedRisks.length > 0 ? (
                <AlertTriangle size={18} />
              ) : (
                <CheckCircle2 size={18} />
              )}
              <strong>
                Posture:{' '}
                {overview.status === 'attention_required'
                  ? 'Attention Required (Active Alerts / Integrity Findings)'
                  : unresolvedRisks.length > 0
                    ? `Active Controls Hardened (${unresolvedRisks.length} Advisory Item(s))`
                    : 'Verified Controls Active'}
              </strong>
            </div>
            {unresolvedRisks.length > 0 && (
              <ul className={styles.riskList}>
                {unresolvedRisks.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        <div className={styles.tabsRow} role="tablist" aria-label="Security Console sections">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`${styles.tabBtn} ${active ? styles.tabBtnActive : ''}`}
                onClick={() => setTab(t.id)}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* SECTION A: SECURITY OVERVIEW */}
        {tab === 'overview' && overview && (
          <section className={styles.sectionGrid} aria-label="Security overview">
            <div className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Open Incidents</div>
                <div className={styles.kpiVal}>{counts.openIncidents ?? 0}</div>
              </div>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Failed Logins (24h)</div>
                <div className={styles.kpiVal}>{counts.failedAuthLast24h ?? 0}</div>
              </div>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Encrypted Vault PDFs</div>
                <div className={styles.kpiVal}>{docs.total ?? 0}</div>
              </div>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Quarantined PDFs</div>
                <div className={styles.kpiVal}>{docs.quarantined ?? 0}</div>
              </div>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>MFA Enrolled Users</div>
                <div className={styles.kpiVal}>
                  {counts.mfaEnabledUsers ?? 0}/{counts.users ?? 0}
                </div>
              </div>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Audit Chain Status</div>
                <div className={styles.kpiVal}>
                  {overview.auditIntegrity?.verified ? 'Valid' : 'Broken'}
                </div>
              </div>
            </div>

            <div className={styles.panelCard}>
              <div className={styles.panelHeaderRow}>
                <h2>
                  <KeyRound size={16} />
                  <span>Encryption &amp; Key Management</span>
                </h2>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={busyAction}
                  onClick={handleDryRunRotation}
                >
                  Test Key Rotation (Dry Run)
                </button>
              </div>
              <div className={styles.metaGrid}>
                <div>
                  <span className={styles.metaLabel}>Active Key Version:</span>{' '}
                  <code>{overview.keyManagement?.activeVersion}</code>
                </div>
                <div>
                  <span className={styles.metaLabel}>Keyring Versions:</span>{' '}
                  <code>{(overview.keyManagement?.availableVersions || []).join(', ')}</code>
                </div>
                <div>
                  <span className={styles.metaLabel}>Protected Workspaces / Boards / Cards:</span>{' '}
                  {counts.workspaces} / {counts.activeBoards} / {counts.activeCards}
                </div>
                <div>
                  <span className={styles.metaLabel}>Audit Entries Verified:</span>{' '}
                  {overview.auditIntegrity?.checkedCount ?? 0} entries
                </div>
              </div>
            </div>
          </section>
        )}

        {/* SECTION B: DATA PROTECTION & EXPORTS */}
        {tab === 'data' && overview && (
          <section className={styles.panelCard} aria-label="Data protection and exports">
            <h2>Customer &amp; Workspace Data Protection</h2>
            <p className={styles.mutedText}>
              Protected exports enforce role checks, per-window rate limits, AES-256-GCM field
              encryption for sensitive credentials/MFA secrets, and audit logging.
            </p>
            <div className={styles.metaGrid}>
              <div>
                <span className={styles.metaLabel}>Bulk Exports (24h):</span>{' '}
                {counts.exportsLast24h ?? 0}
              </div>
              <div>
                <span className={styles.metaLabel}>Active Export Format:</span> Excel (.xlsx) &amp;
                Personal JSON
              </div>
              <div>
                <span className={styles.metaLabel}>Password KDF:</span> scrypt (N=32768, r=8, p=1)
              </div>
              <div>
                <span className={styles.metaLabel}>Session Storage:</span> HttpOnly Cookies Only
                (Zero localStorage JWTs)
              </div>
            </div>
          </section>
        )}

        {/* SECTION C: DOCUMENT VAULT */}
        {tab === 'documents' && (
          <section className={styles.panelCard} aria-label="Encrypted document vault">
            <div className={styles.panelHeaderRow}>
              <h2>Encrypted PDF Document Vault ({vaultDocs.length})</h2>
              <span className={styles.mutedText}>
                Verified: {docs.verified ?? 0} &bull; Pending: {docs.pending_verification ?? 0}{' '}
                &bull; Quarantined: {docs.quarantined ?? 0} &bull; Integrity Failures:{' '}
                {docs.integrityFailures ?? 0}
              </span>
            </div>

            {vaultDocs.length === 0 ? (
              <p className={styles.mutedText}>No documents uploaded to the encrypted vault yet.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Board</th>
                      <th>Type</th>
                      <th>Version</th>
                      <th>Status</th>
                      <th>SHA-256 Prefix</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vaultDocs.map((d) => (
                      <tr key={d.documentId}>
                        <td>{d.originalFilename}</td>
                        <td>{d.board?.title || '-'}</td>
                        <td>{d.documentType}</td>
                        <td>v{d.documentVersion}</td>
                        <td>
                          <span className={styles.badge}>{d.status}</span>
                        </td>
                        <td>
                          <code>{String(d.integrityHash || '').slice(0, 14)}...</code>
                        </td>
                        <td className={styles.actionsCell}>
                          {d.status !== 'verified' && (
                            <button
                              type="button"
                              className={styles.miniBtn}
                              disabled={busyAction}
                              onClick={() => handleDocAction(d.documentId, 'verify')}
                            >
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            className={styles.miniBtn}
                            disabled={busyAction}
                            onClick={() => handleDocAction(d.documentId, 'integrity')}
                          >
                            Verify SHA-256
                          </button>
                          {d.status !== 'quarantined' && (
                            <button
                              type="button"
                              className={styles.miniDangerBtn}
                              disabled={busyAction}
                              onClick={() => handleDocAction(d.documentId, 'quarantine')}
                            >
                              Quarantine
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* SECTION D: EMPLOYEE SECURITY */}
        {tab === 'employees' && (
          <section className={styles.panelCard} aria-label="Employee security management">
            <h2>Accounts, MFA &amp; Active Sessions ({employees.length})</h2>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Masked Email</th>
                    <th>Security Role</th>
                    <th>Status</th>
                    <th>MFA</th>
                    <th>Sessions</th>
                    <th>Last Login IP</th>
                    <th>Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((emp) => (
                    <tr key={emp._id}>
                      <td>
                        <strong>{emp.name}</strong>
                        <div className={styles.mutedSmall}>@{emp.username}</div>
                      </td>
                      <td>
                        <code>{emp.emailMasked}</code>
                      </td>
                      <td>{emp.securityRole}</td>
                      <td>
                        <span className={styles.badge}>{emp.accountStatus}</span>
                      </td>
                      <td>{emp.mfaEnabled ? 'Enabled' : 'Off'}</td>
                      <td>{emp.activeSessionCount}</td>
                      <td>
                        <code>{emp.lastLoginIpMasked || '-'}</code>
                      </td>
                      <td className={styles.actionsCell}>
                        {emp.accountStatus === 'active' ? (
                          <button
                            type="button"
                            className={styles.miniDangerBtn}
                            disabled={busyAction || emp._id === user?._id}
                            onClick={() => handleEmployeeAction(emp._id, 'suspend')}
                          >
                            <Lock size={12} />
                            <span>Suspend</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.miniBtn}
                            disabled={busyAction}
                            onClick={() => handleEmployeeAction(emp._id, 'unlock')}
                          >
                            <Unlock size={12} />
                            <span>Unlock</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className={styles.miniBtn}
                          disabled={busyAction}
                          onClick={() => handleEmployeeAction(emp._id, 'revoke')}
                        >
                          Revoke Sessions
                        </button>
                        <button
                          type="button"
                          className={styles.miniBtn}
                          disabled={busyAction}
                          onClick={() => handleEmployeeAction(emp._id, 'toggle_role')}
                        >
                          Toggle Admin
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* SECTION E: API & THREAT TELEMETRY */}
        {tab === 'api' && overview && (
          <section className={styles.sectionGrid} aria-label="API security telemetry">
            <div className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Total API Requests</div>
                <div className={styles.kpiVal}>{runtime.totalApiRequests ?? 0}</div>
              </div>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Blocked Requests</div>
                <div className={styles.kpiVal}>{runtime.blockedRequests ?? 0}</div>
              </div>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Rate Limit Events</div>
                <div className={styles.kpiVal}>{runtime.rateLimitEvents ?? 0}</div>
              </div>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Validation Failures</div>
                <div className={styles.kpiVal}>{runtime.validationFailures ?? 0}</div>
              </div>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>Injection Blocks</div>
                <div className={styles.kpiVal}>{runtime.injectionAttempts ?? 0}</div>
              </div>
              <div className={styles.kpiCard}>
                <div className={styles.kpiLabel}>CSRF Blocks</div>
                <div className={styles.kpiVal}>{runtime.csrfBlocks ?? 0}</div>
              </div>
            </div>

            <div className={styles.panelCard}>
              <h2>Suspicious Activity Watchlist</h2>
              {(overview.suspiciousActors || []).length === 0 ? (
                <p className={styles.mutedText}>No elevated risk actor bursts in current window.</p>
              ) : (
                <ul className={styles.riskList}>
                  {overview.suspiciousActors.map((a) => (
                    <li key={a.actorKey}>
                      Actor <code>{a.actorKey}</code>: failedAuth={a.failedAuth}, denied=
                      {a.deniedRequests}, exports={a.exports}, docDownloads={a.docDownloads}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        )}

        {/* SECTION F: INCIDENTS */}
        {tab === 'incidents' && (
          <section className={styles.panelCard} aria-label="Incident management">
            <h2>Security Incidents ({incidents.length})</h2>
            {incidents.length === 0 ? (
              <p className={styles.mutedText}>No security incidents recorded.</p>
            ) : (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Incident ID</th>
                      <th>Severity</th>
                      <th>Title</th>
                      <th>Signals</th>
                      <th>Score</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {incidents.map((inc) => (
                      <tr key={inc.incidentId}>
                        <td>
                          <code>{inc.incidentId}</code>
                        </td>
                        <td>
                          <span className={styles.badge}>{inc.severity}</span>
                        </td>
                        <td>{inc.title}</td>
                        <td>{(inc.signals || []).join(', ')}</td>
                        <td>{inc.riskScore}</td>
                        <td>{inc.status}</td>
                        <td className={styles.actionsCell}>
                          <button
                            type="button"
                            className={styles.miniBtn}
                            disabled={busyAction}
                            onClick={() => handleIncidentStatus(inc.incidentId, 'investigating')}
                          >
                            Investigate
                          </button>
                          <button
                            type="button"
                            className={styles.miniBtn}
                            disabled={busyAction}
                            onClick={() => handleIncidentStatus(inc.incidentId, 'contained')}
                          >
                            Contain
                          </button>
                          <button
                            type="button"
                            className={styles.miniBtn}
                            disabled={busyAction}
                            onClick={() => handleIncidentStatus(inc.incidentId, 'resolved')}
                          >
                            Resolve
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* SECTION G: AUDIT LOGS */}
        {tab === 'audit' && (
          <section className={styles.panelCard} aria-label="Security audit logs">
            <div className={styles.panelHeaderRow}>
              <h2>Tamper-Evident Security Audit Logs</h2>
              <div className={styles.actionsCell}>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  disabled={busyAction}
                  onClick={handleVerifyAuditChain}
                >
                  Verify Hash Chain
                </button>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => securityApi.downloadAuditExport()}
                >
                  <Download size={14} />
                  <span>Export Logs</span>
                </button>
              </div>
            </div>

            <div className={styles.filterBar}>
              <input
                type="search"
                className={styles.filterInput}
                placeholder="Filter action, resource, masked user, or request ID..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
              />
              <select
                className={styles.filterSelect}
                value={auditOutcome}
                onChange={(e) => setAuditOutcome(e.target.value)}
              >
                <option value="">All outcomes</option>
                <option value="success">Success</option>
                <option value="denied">Denied</option>
                <option value="error">Error</option>
              </select>
              <select
                className={styles.filterSelect}
                value={auditRisk}
                onChange={(e) => setAuditRisk(e.target.value)}
              >
                <option value="">All risk levels</option>
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
              <button
                type="button"
                className={styles.primaryBtn}
                onClick={() => fetchFilteredLogs(1)}
              >
                Apply Filters
              </button>
            </div>

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Action</th>
                    <th>User</th>
                    <th>Resource</th>
                    <th>Outcome</th>
                    <th>Risk</th>
                    <th>IP</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log.eventId}>
                      <td>{new Date(log.timestamp).toLocaleString()}</td>
                      <td>
                        <code>{log.action}</code>
                      </td>
                      <td>{log.userEmailMasked || 'anonymous'}</td>
                      <td>
                        {log.resourceType}
                        {log.resourceId ? `:${String(log.resourceId).slice(0, 14)}` : ''}
                      </td>
                      <td>
                        <span className={styles.badge}>{log.outcome}</span>
                      </td>
                      <td>
                        {log.riskLevel} ({log.riskScore})
                      </td>
                      <td>
                        <code>{log.ipMasked}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {auditPages > 1 && (
              <div className={styles.paginationRow}>
                <button
                  type="button"
                  className={styles.miniBtn}
                  disabled={auditPage <= 1}
                  onClick={() => fetchFilteredLogs(auditPage - 1)}
                >
                  Previous
                </button>
                <span>
                  Page {auditPage} of {auditPages}
                </span>
                <button
                  type="button"
                  className={styles.miniBtn}
                  disabled={auditPage >= auditPages}
                  onClick={() => fetchFilteredLogs(auditPage + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
