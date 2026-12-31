import { useEffect, useState } from 'react';
import { Globe, Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getApiErrorMessage } from '../../api/axios';
import userApi from '../../api/userApi';
import ProfileShell from '../../components/ProfileShell';
import { useToast } from '../../context/ToastContext';
import useAuth from '../../hooks/useAuth';
import styles from './ProfilePages.module.css';

function PrivacyBannerIllustration() {
  return (
    <div className={styles.bannerSvgWrap} aria-hidden="true">
      <svg viewBox="0 0 680 128" width="100%" height="128" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="profileBannerBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#352C63" />
            <stop offset="55%" stopColor="#4B3167" />
            <stop offset="100%" stopColor="#6E407A" />
          </linearGradient>
        </defs>
        <rect width="680" height="128" fill="url(#profileBannerBg)" />
        <circle cx="140" cy="40" r="22" fill="#579DFF" opacity="0.24" />
        <circle cx="535" cy="86" r="26" fill="#4BCE97" opacity="0.24" />
        <circle cx="485" cy="34" r="18" fill="#E074C6" opacity="0.24" />
        <g transform="translate(274, 18)">
          <rect x="0" y="0" width="132" height="92" rx="14" fill="#22272B" stroke="#9F8FEF" strokeWidth="2" />
          <circle cx="66" cy="36" r="18" fill="#579DFF" opacity="0.25" />
          <rect x="30" y="62" width="72" height="10" rx="5" fill="#9F8FEF" opacity="0.65" />
          <rect x="44" y="77" width="44" height="6" rx="3" fill="#B6C2CF" opacity="0.4" />
        </g>
      </svg>
    </div>
  );
}

export default function ProfileVisibilityPage() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name || '');
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(user?.name || '');
    setUsername(user?.username || '');
    setBio(user?.bio || '');
  }, [user]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim() || !username.trim()) {
      toast.error('Full name and username are required.');
      return;
    }

    setSaving(true);
    try {
      const updated = await userApi.updateProfile({
        name: name.trim(),
        username: username.trim().toLowerCase(),
        bio: bio.trim(),
      });
      setUser(updated);
      toast.success('Profile and visibility settings saved.');
      if (updated.username) {
        navigate(`/u/${updated.username}/profile`, { replace: true });
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not update profile'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <ProfileShell title="Profile and Visibility">
      <h1 className={styles.pageTitle}>Profile and Visibility</h1>

      <PrivacyBannerIllustration />

      <h2 className={styles.sectionHeading}>Manage your personal information</h2>
      <div className={styles.infoCard}>
        <p>
          This is your TaskBoard account. Manage your display name, public handle, and bio below.
          Account security, session revocation, and accessibility preferences are available under
          Settings.
        </p>
        <p>
          Your email address (<strong>{user?.email}</strong>) remains private to you and your board
          collaborators.
        </p>
      </div>

      <h3 className={styles.subHeading}>About</h3>
      <p className={styles.requiredNote}>
        Required fields are marked with an asterisk<span className={styles.asterisk}>*</span>
      </p>

      <form className={styles.form} onSubmit={handleSubmit}>
        <div className={styles.field}>
          <div className={styles.fieldHeader}>
            <label htmlFor="profile-name" className={styles.label}>
              Full name<span className={styles.asterisk}>*</span>
            </label>
            <span className={styles.visibilityMeta}>
              <Lock size={13} aria-hidden="true" />
              <span>Visible to workspace members</span>
            </span>
          </div>
          <input
            id="profile-name"
            type="text"
            className={styles.input}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div className={styles.field}>
          <div className={styles.fieldHeader}>
            <label htmlFor="profile-username" className={styles.label}>
              Username<span className={styles.asterisk}>*</span>
            </label>
            <span className={styles.visibilityMeta}>
              <Globe size={13} aria-hidden="true" />
              <span>Always public. Anyone with a link to your profile can see this.</span>
            </span>
          </div>
          <input
            id="profile-username"
            type="text"
            autoComplete="username"
            className={styles.input}
            minLength={3}
            maxLength={40}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />
        </div>

        <div className={styles.field}>
          <div className={styles.fieldHeader}>
            <label htmlFor="profile-bio" className={styles.label}>
              Bio
            </label>
            <span className={styles.visibilityMeta}>
              <Globe size={13} aria-hidden="true" />
              <span>Always public. Anyone with a link to your profile can see this.</span>
            </span>
          </div>
          <textarea
            id="profile-bio"
            className={styles.textarea}
            maxLength={500}
            placeholder="Share a short bio about your role or focus..."
            value={bio}
            onChange={(e) => setBio(e.target.value)}
          />
        </div>

        <div className={styles.saveRow}>
          <button type="submit" className={styles.primaryBtn} disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </form>
    </ProfileShell>
  );
}
