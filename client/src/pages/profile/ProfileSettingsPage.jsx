import { useEffect, useState } from 'react';
import { AlertTriangle, Download, LogOut, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getApiErrorMessage } from '../../api/axios';
import securityApi from '../../api/securityApi';
import userApi from '../../api/userApi';
import ProfileShell from '../../components/ProfileShell';
import { useToast } from '../../context/ToastContext';
import useAuth from '../../hooks/useAuth';
import styles from './ProfilePages.module.css';

const EMAIL_TYPE_ITEMS = [
  ['comments', 'Comments', 'New comments added on cards you’re watching'],
  ['dueDates', 'Due dates', 'Due dates are added, changed, or approaching on a card you’re watching'],
  ['removedFromCard', 'You’re removed from a card', 'Someone removes you as a member from a card'],
  ['attachments', 'Attachments added', 'Files or links added to cards you’re watching'],
  ['cardsCreated', 'Cards created', 'New cards created on boards you’re watching'],
  ['cardsMoved', 'Cards moved', 'Cards you’re watching are moved between lists or boards'],
  ['cardsArchived', 'Cards archived', 'Cards you’re watching are archived (or unarchived)'],
];

export default function ProfileSettingsPage() {
  const { user, setUser } = useAuth();
  const toast = useToast();

  const [sessionCount, setSessionCount] = useState(1);
  const [revoking, setRevoking] = useState(false);
  const [exporting, setExporting] = useState(false);

  // MFA management state
  const [mfaSetup, setMfaSetup] = useState(null);
  const [mfaCodeInput, setMfaCodeInput] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [disableMfaOpen, setDisableMfaOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);

  const prefs = user?.preferences || {};
  const emailFrequency = prefs.emailFrequency || 'periodically';
  const emailTypes = prefs.emailTypes || {};
  const handle = user?.username || 'me';

  useEffect(() => {
    userApi
      .getMySessions()
      .then((d) => setSessionCount(d.activeSessionCount || 1))
      .catch(() => {});
  }, []);

  async function savePrefs(partial, feedbackMsg = 'Preference updated') {
    try {
      const updatedUser = await userApi.updatePreferences(partial);
      setUser(updatedUser);
      if (feedbackMsg) toast.success(feedbackMsg);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update preference'));
    }
  }

  const allEmailTypesChecked = EMAIL_TYPE_ITEMS.every(([key]) => emailTypes[key] !== false);

  async function toggleAllEmailTypes() {
    const nextVal = !allEmailTypesChecked;
    const nextObj = {};
    for (const [key] of EMAIL_TYPE_ITEMS) {
      nextObj[key] = nextVal;
    }
    await savePrefs({ emailTypes: nextObj });
  }

  async function handleRevokeOtherSessions() {
    setRevoking(true);
    try {
      const res = await userApi.revokeOtherSessions();
      setSessionCount(res.activeSessionCount);
      toast.success(res.message || 'Signed out of all other sessions.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not revoke sessions'));
    } finally {
      setRevoking(false);
    }
  }

  async function handleDownloadExport() {
    setExporting(true);
    try {
      await userApi.downloadPersonalExport();
      toast.success('Personal data JSON downloaded.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not download personal data'));
    } finally {
      setExporting(false);
    }
  }

  async function handleStartMfaSetup() {
    setMfaBusy(true);
    try {
      const res = await securityApi.setupMfa();
      setMfaSetup(res);
      setRecoveryCodes([]);
      setMfaCodeInput('');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not start MFA setup'));
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleConfirmMfaEnable(e) {
    e.preventDefault();
    if (!mfaCodeInput.trim()) return;
    setMfaBusy(true);
    try {
      const res = await securityApi.verifyMfa(mfaCodeInput.trim());
      setUser(res.user);
      setMfaSetup(null);
      setMfaCodeInput('');
      setRecoveryCodes(res.recoveryCodes || []);
      toast.success('Two-factor authentication enabled!');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Invalid verification code'));
    } finally {
      setMfaBusy(false);
    }
  }

  async function handleDisableMfa(e) {
    e.preventDefault();
    setMfaBusy(true);
    try {
      const res = await securityApi.disableMfa({
        code: disableCode.trim(),
        password: disablePassword,
      });
      setUser(res.user);
      setDisableMfaOpen(false);
      setDisablePassword('');
      setDisableCode('');
      setRecoveryCodes([]);
      toast.info('Two-factor authentication disabled.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not disable MFA'));
    } finally {
      setMfaBusy(false);
    }
  }

  function handleDownloadDiagnosticBundle() {
    const bundle = {
      generatedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      user: {
        id: user?._id,
        username: user?.username,
        preferences: user?.preferences,
      },
      activeSessionCount: sessionCount,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `taskboard-support-bundle-${handle}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    toast.info('Support diagnostic bundle downloaded.');
  }

  return (
    <ProfileShell title="Settings">
      <h1 className={styles.pageTitle}>Settings</h1>

      {/* Email notifications */}
      <section className={styles.settingBlock} aria-label="Email notifications">
        <h2 className={styles.sectionHeading} style={{ marginTop: 0 }}>
          Email notifications
        </h2>

        <h3 className={styles.subHeading}>Frequency</h3>
        <p className={styles.settingDesc}>
          Email notifications can be sent ‘Instantly’ (as soon as they occur) or ‘Periodically’
          (hourly). If you’d like to opt-out of all notification emails, set the frequency as
          ‘Never’.
        </p>

        <div className={styles.radioGroup} role="radiogroup" aria-label="Email frequency">
          {[
            ['never', 'Never'],
            ['periodically', 'Periodically'],
            ['instantly', 'Instantly'],
          ].map(([val, label]) => (
            <label key={val} className={styles.choiceRow}>
              <input
                type="radio"
                name="emailFrequency"
                value={val}
                checked={emailFrequency === val}
                onChange={() => savePrefs({ emailFrequency: val })}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>

        <h3 className={styles.subHeading}>Email notification preferences</h3>
        <p className={styles.settingDesc}>
          These preferences apply to email notifications for boards, lists, and cards you&apos;re
          watching. You&apos;ll always get alerts for invites and direct assignments.
        </p>

        <div className={styles.checkGroup}>
          <label className={styles.choiceRow}>
            <input
              type="checkbox"
              checked={allEmailTypesChecked}
              disabled={emailFrequency === 'never'}
              onChange={toggleAllEmailTypes}
            />
            <strong>Select all</strong>
          </label>

          {EMAIL_TYPE_ITEMS.map(([key, label, hint]) => (
            <label key={key} className={styles.choiceRow}>
              <input
                type="checkbox"
                checked={emailTypes[key] !== false}
                disabled={emailFrequency === 'never'}
                onChange={() =>
                  savePrefs({
                    emailTypes: { [key]: !(emailTypes[key] !== false) },
                  })
                }
              />
              <span>
                <span>{label}</span>
                <span className={styles.choiceHint}>{hint}</span>
              </span>
            </label>
          ))}
        </div>
      </section>

      {/* Suggestions */}
      <section className={styles.settingBlock} aria-label="Suggestions">
        <h2 className={styles.sectionHeading} style={{ marginTop: 0 }}>
          Suggestions
        </h2>
        <p className={styles.settingDesc}>
          While you use TaskBoard, you&apos;ll get suggestions for actions that you do often, or
          have done recently. For example, when adding a label, or moving a card.
        </p>
        <button
          type="button"
          className={styles.secondaryBtn}
          onClick={() =>
            savePrefs({ suggestionsEnabled: !(prefs.suggestionsEnabled !== false) })
          }
        >
          {prefs.suggestionsEnabled !== false ? 'Disable suggestions' : 'Enable suggestions'}
        </button>
      </section>

      {/* Accessibility */}
      <section className={styles.settingBlock} aria-label="Accessibility">
        <h2 className={styles.sectionHeading} style={{ marginTop: 0 }}>
          Accessibility
        </h2>

        <h3 className={styles.subHeading}>Colorblind friendly mode</h3>
        <div className={styles.switchRow}>
          <p className={styles.settingDesc} style={{ margin: 0 }}>
            Enabling colorblind friendly mode adds distinct symbols to all labels across all boards
            on your TaskBoard account so labels stay distinguishable without relying solely on
            color.
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(prefs.colorblindMode)}
            aria-label="Enable colorblind friendly mode"
            className={`${styles.switchBtn} ${prefs.colorblindMode ? styles.switchBtnOn : ''}`}
            onClick={() => savePrefs({ colorblindMode: !prefs.colorblindMode })}
          >
            <span className={styles.switchKnob} />
          </button>
        </div>

        <h3 className={styles.subHeading}>Keyboard shortcuts</h3>
        <div className={styles.switchRow}>
          <p className={styles.settingDesc} style={{ margin: 0 }}>
            Enable quick keyboard shortcuts (<code>/</code> search, <code>F</code> board filter,{' '}
            <code>Q</code> assigned to me).
          </p>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.keyboardShortcutsEnabled !== false}
            aria-label="Enable keyboard shortcuts"
            className={`${styles.switchBtn} ${
              prefs.keyboardShortcutsEnabled !== false ? styles.switchBtnOn : ''
            }`}
            onClick={() =>
              savePrefs({
                keyboardShortcutsEnabled: !(prefs.keyboardShortcutsEnabled !== false),
              })
            }
          >
            <span className={styles.switchKnob} />
          </button>
        </div>
      </section>

      {/* Applications */}
      <section className={styles.settingBlock} aria-label="Applications">
        <h2 className={styles.sectionHeading} style={{ marginTop: 0 }}>
          Applications
        </h2>
        <p className={styles.settingDesc}>
          This section has moved.{' '}
          <Link to={`/u/${handle}/account/applications`}>
            View and manage these in Applications
          </Link>
          .
        </p>
      </section>

      {/* Two-Factor Authentication (Zero-Trust MFA) */}
      <section className={styles.settingBlock} aria-label="Two-factor authentication">
        <h2 className={styles.sectionHeading} style={{ marginTop: 0 }}>
          Two-Factor Authentication (MFA)
        </h2>
        <p className={styles.settingDesc}>
          Status:{' '}
          <strong>{user?.mfaEnabled ? 'Enabled (TOTP Active)' : 'Not enabled'}</strong>. Protect
          your account, sensitive documents, and exports with a 6-digit authenticator code.
        </p>

        {recoveryCodes.length > 0 && (
          <div className={styles.warningCallout} style={{ flexDirection: 'column', gap: 6 }}>
            <strong>Save your single-use recovery codes safely (shown once):</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontFamily: 'monospace', fontSize: 12 }}>
              {recoveryCodes.map((rc) => (
                <code key={rc}>{rc}</code>
              ))}
            </div>
          </div>
        )}

        {!user?.mfaEnabled ? (
          mfaSetup ? (
            <form onSubmit={handleConfirmMfaEnable} style={{ display: 'grid', gap: 10, maxWidth: 460 }}>
              <div className={styles.infoCallout} style={{ flexDirection: 'column', gap: 6 }}>
                <span>
                  Add this key to your authenticator app (Google Authenticator, 1Password, Authy):
                </span>
                <code style={{ wordBreak: 'break-all', fontWeight: 700 }}>{mfaSetup.secretBase32}</code>
                <span style={{ fontSize: 11, opacity: 0.8, wordBreak: 'break-all' }}>
                  OTPAuth URI: {mfaSetup.otpauthUrl}
                </span>
              </div>
              <input
                type="text"
                className={styles.input}
                placeholder="Enter 6-digit code to confirm"
                aria-label="Enter 6-digit MFA code"
                value={mfaCodeInput}
                onChange={(e) => setMfaCodeInput(e.target.value)}
                required
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className={styles.primaryBtn} disabled={mfaBusy}>
                  {mfaBusy ? 'Verifying...' : 'Verify & Enable MFA'}
                </button>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  onClick={() => setMfaSetup(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={mfaBusy}
              onClick={handleStartMfaSetup}
            >
              <ShieldCheck size={14} aria-hidden="true" />
              <span>{mfaBusy ? 'Preparing...' : 'Set up Two-Factor Authentication'}</span>
            </button>
          )
        ) : disableMfaOpen ? (
          <form onSubmit={handleDisableMfa} style={{ display: 'grid', gap: 10, maxWidth: 420 }}>
            <input
              type="password"
              className={styles.input}
              placeholder="Current password (if set)"
              value={disablePassword}
              onChange={(e) => setDisablePassword(e.target.value)}
            />
            <input
              type="text"
              className={styles.input}
              placeholder="Current 6-digit code or recovery code"
              value={disableCode}
              onChange={(e) => setDisableCode(e.target.value)}
              required
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className={styles.primaryBtn} disabled={mfaBusy}>
                Confirm disable MFA
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                onClick={() => setDisableMfaOpen(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => setDisableMfaOpen(true)}
          >
            Disable Two-Factor Authentication
          </button>
        )}
      </section>

      {/* Sessions */}
      <section className={styles.settingBlock} aria-label="Sessions">
        <h2 className={styles.sectionHeading} style={{ marginTop: 0 }}>
          Sessions
        </h2>
        <p className={styles.settingDesc}>
          Active refresh sessions on your account: <strong>{sessionCount}</strong>. Log out of all
          other browsers or devices while keeping your current session signed in.
        </p>
        <button
          type="button"
          className={styles.secondaryBtn}
          disabled={revoking || sessionCount <= 1}
          onClick={handleRevokeOtherSessions}
        >
          <LogOut size={14} aria-hidden="true" />
          <span>{revoking ? 'Signing out...' : 'Log out other devices'}</span>
        </button>
      </section>

      {/* Personal data export */}
      <section className={styles.settingBlock} aria-label="Personal data export">
        <h2 className={styles.sectionHeading} style={{ marginTop: 0 }}>
          Personal data export
        </h2>
        <p className={styles.settingDesc}>
          Download a <code>.json</code> file containing your personal information stored in
          TaskBoard, including profile data, preferences, boards, assigned cards, and comments.
        </p>
        <button
          type="button"
          className={styles.secondaryBtn}
          disabled={exporting}
          onClick={handleDownloadExport}
        >
          <Download size={14} aria-hidden="true" />
          <span>{exporting ? 'Preparing export...' : 'Download personal data'}</span>
        </button>
      </section>

      {/* TaskBoard Support */}
      <section className={styles.settingBlock} style={{ borderBottom: 'none' }} aria-label="Support">
        <h2 className={styles.sectionHeading} style={{ marginTop: 0 }}>
          TaskBoard Support
        </h2>
        <p className={styles.settingDesc}>
          Support may ask you to download a diagnostic bundle containing session metadata.
        </p>
        <div className={styles.warningCallout}>
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <span>
            This file may include personal or account metadata. Only share it with trusted support.
          </span>
        </div>
        <button type="button" className={styles.secondaryBtn} onClick={handleDownloadDiagnosticBundle}>
          <Download size={14} aria-hidden="true" />
          <span>Download support bundle</span>
        </button>
      </section>
    </ProfileShell>
  );
}
