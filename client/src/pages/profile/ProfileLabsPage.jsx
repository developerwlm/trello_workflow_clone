import { Megaphone, Sparkles } from 'lucide-react';
import { getApiErrorMessage } from '../../api/axios';
import userApi from '../../api/userApi';
import ProfileShell from '../../components/ProfileShell';
import { useToast } from '../../context/ToastContext';
import useAuth from '../../hooks/useAuth';
import styles from './ProfilePages.module.css';

export default function ProfileLabsPage() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const prefs = user?.preferences || {};

  async function togglePref(partial) {
    try {
      const updated = await userApi.updatePreferences(partial);
      setUser(updated);
      toast.success('Labs preference updated.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update Labs preference'));
    }
  }

  return (
    <ProfileShell title="Labs">
      <div className={styles.pageTitle}>
        <h1 style={{ margin: 0, font: 'inherit' }}>Labs</h1>
        <button
          type="button"
          className={styles.secondaryBtn}
          onClick={() => toast.info('Thanks for your interest! Labs feedback noted.')}
        >
          <Megaphone size={14} aria-hidden="true" />
          <span>Provide feedback</span>
        </button>
      </div>

      <div className={styles.switchRow}>
        <p className={styles.settingDesc} style={{ margin: 0 }}>
          Get early access to new TaskBoard features before they launch. They&apos;re still in
          development, so expect the occasional experiment.
        </p>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(prefs.labsEnabled)}
          aria-label="Enable TaskBoard Labs"
          className={`${styles.switchBtn} ${prefs.labsEnabled ? styles.switchBtnOn : ''}`}
          onClick={() => togglePref({ labsEnabled: !prefs.labsEnabled })}
        >
          <span className={styles.switchKnob} />
        </button>
      </div>

      <article className={styles.labsCard}>
        <div className={styles.labsHero}>
          <Sparkles size={32} aria-hidden="true" />
          <div>
            <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.06em', opacity: 0.85 }}>
              Experimental Preview
            </div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>Custom Widget Cards</div>
          </div>
        </div>

        <div style={{ padding: 18 }}>
          <div className={styles.switchRow} style={{ marginTop: 0 }}>
            <div>
              <h2 className={styles.subHeading} style={{ margin: '0 0 6px' }}>
                Custom Widget Cards
              </h2>
              <p className={styles.settingDesc} style={{ margin: 0 }}>
                Generate rich visual card fronts and structured quick-templates directly inside
                your workflow lists.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(prefs.customWidgetCards)}
              aria-label="Toggle Custom Widget Cards"
              className={`${styles.switchBtn} ${
                prefs.customWidgetCards ? styles.switchBtnOn : ''
              }`}
              onClick={() =>
                togglePref({
                  labsEnabled: true,
                  customWidgetCards: !prefs.customWidgetCards,
                })
              }
            >
              <span className={styles.switchKnob} />
            </button>
          </div>
        </div>
      </article>
    </ProfileShell>
  );
}
