import { useCallback, useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { getApiErrorMessage } from '../../api/axios';
import userApi from '../../api/userApi';
import ProfileShell from '../../components/ProfileShell';
import { useToast } from '../../context/ToastContext';
import { formatRelativeTime } from '../../utils/boardThemes';
import styles from './ProfilePages.module.css';

export default function ProfileApplicationsPage() {
  const toast = useToast();
  const [tab, setTab] = useState('auth');
  const [googleLinked, setGoogleLinked] = useState(false);
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadApps = useCallback(async () => {
    setLoading(true);
    try {
      const data = await userApi.getMyApplications();
      setGoogleLinked(Boolean(data.googleLinked));
      setRules(data.rules || []);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not load applications'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadApps();
  }, [loadApps]);

  async function handleRevokeRule(rule) {
    try {
      const updated = await userApi.revokeApplicationRule(rule._id);
      setRules((prev) => prev.map((r) => (r._id === rule._id ? { ...r, enabled: updated.enabled } : r)));
      toast.info(`Disabled automation "${rule.name}"`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not disable automation'));
    }
  }

  return (
    <ProfileShell title="Applications">
      <h1 className={styles.pageTitle}>Applications</h1>

      <div className={styles.tabsBar} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'auth'}
          className={`${styles.tabBtn} ${tab === 'auth' ? styles.tabBtnActive : ''}`}
          onClick={() => setTab('auth')}
        >
          TaskBoard Auth
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'oauth'}
          className={`${styles.tabBtn} ${tab === 'oauth' ? styles.tabBtnActive : ''}`}
          onClick={() => setTab('oauth')}
        >
          OAuth 2.0
        </button>
      </div>

      {loading ? (
        <div className={styles.emptyBox}>
          <p className={styles.emptyBoxTitle}>Loading connected applications...</p>
        </div>
      ) : tab === 'auth' ? (
        <div>
          <p className={styles.settingDesc}>
            Manage board automation engines and internal TaskBoard application integrations.
          </p>

          {rules.length === 0 ? (
            <div className={styles.emptyBox}>
              <p className={styles.emptyBoxTitle}>No active automation applications authorized.</p>
            </div>
          ) : (
            rules.map((rule) => (
              <div key={rule._id} className={styles.appCard}>
                <div>
                  <h4 style={{ margin: '0 0 6px', fontSize: 15, color: 'var(--tb-text-strong)' }}>
                    Automation Butler &middot; {rule.name}
                  </h4>
                  <div style={{ fontSize: 12.5, color: 'var(--tb-text-muted)', lineHeight: '19px' }}>
                    <div>Rule ID: {rule._id}</div>
                    <div>Board: {rule.board?.title || 'Board'}</div>
                    <div>Read and write access on board cards, checklists, and notifications</div>
                    <div>
                      Status: <strong>{rule.enabled ? 'Active' : 'Revoked / Disabled'}</strong>{' '}
                      &middot; Created {formatRelativeTime(rule.createdAt)}
                    </div>
                  </div>
                </div>

                {rule.enabled && (
                  <button
                    type="button"
                    className={styles.dangerBtn}
                    onClick={() => handleRevokeRule(rule)}
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div>
          <div className={styles.infoCallout}>
            <Info size={18} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>
              Manage external OAuth 2.0 sign-in providers linked to your TaskBoard account.
            </span>
          </div>

          <div className={styles.appCard}>
            <div>
              <h4 style={{ margin: '0 0 4px', fontSize: 15, color: 'var(--tb-text-strong)' }}>
                Google Sign-In (OAuth 2.0)
              </h4>
              <div style={{ fontSize: 13, color: 'var(--tb-text-subtle)' }}>
                {googleLinked
                  ? 'Connected: Your Google account is linked via verified email.'
                  : 'Not connected: Sign in with Google on the login page using the same email to link automatically.'}
              </div>
            </div>
            <span className={styles.miniPill}>{googleLinked ? 'Connected' : 'Not linked'}</span>
          </div>
        </div>
      )}
    </ProfileShell>
  );
}
