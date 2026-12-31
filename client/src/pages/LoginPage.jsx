import { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import authApi from '../api/authApi';
import { getApiErrorMessage } from '../api/axios';
import AuthLayout from '../components/AuthLayout';
import { useToast } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import styles from './AuthPages.module.css';

function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

const OAUTH_ERROR_MESSAGES = {
  google_not_configured:
    'Google Sign-In is not configured on the server yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.',
  google_auth_failed: 'Google authentication could not be completed. Please try again.',
  account_restricted:
    'Your account is currently locked or suspended. Please reset your password or contact an administrator.',
};

export default function LoginPage() {
  const { login, completeMfaLogin, googleAuthEnabled } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mfaChallengeToken, setMfaChallengeToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const oauthError = searchParams.get('error');
    if (oauthError) {
      setError(OAUTH_ERROR_MESSAGES[oauthError] || oauthError);
    }
    const mfaParam = searchParams.get('mfa');
    if (mfaParam) {
      setMfaChallengeToken(mfaParam);
    }
  }, [searchParams]);

  const from = location.state?.from
    ? `${location.state.from.pathname || '/boards'}${location.state.from.search || ''}`
    : '/boards';

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await login({ email: email.trim(), password });
      if (result?.mfaRequired && result?.mfaChallengeToken) {
        setMfaChallengeToken(result.mfaChallengeToken);
        setMfaCode('');
        return;
      }
      toast.success(`Welcome back, ${result.name}!`);
      navigate(from, { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to log in.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMfaSubmit(e) {
    e.preventDefault();
    setError('');
    if (!mfaCode.trim()) {
      setError('Enter your 6-digit authenticator code or recovery code.');
      return;
    }

    setSubmitting(true);
    try {
      const user = await completeMfaLogin({
        mfaChallengeToken,
        code: mfaCode.trim(),
      });
      toast.success(`Welcome back, ${user.name}!`);
      navigate(from, { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Invalid MFA verification code.'));
    } finally {
      setSubmitting(false);
    }
  }

  function handleGoogleClick() {
    if (!googleAuthEnabled) {
      setError(OAUTH_ERROR_MESSAGES.google_not_configured);
      return;
    }
    window.location.assign(authApi.getGoogleAuthUrl());
  }

  if (mfaChallengeToken) {
    return (
      <AuthLayout
        title="Two-factor verification"
        subtitle="Enter the 6-digit code from your authenticator app or a recovery code"
      >
        {error && (
          <div className={styles.alertError} role="alert">
            {error}
          </div>
        )}

        <form className={styles.form} onSubmit={handleMfaSubmit} noValidate>
          <div className={styles.field}>
            <label htmlFor="mfa-code" className={styles.label}>
              Authentication code
            </label>
            <input
              id="mfa-code"
              type="text"
              autoComplete="one-time-code"
              className={styles.input}
              placeholder="123456 or A1B2C3-D4E5F6"
              value={mfaCode}
              onChange={(e) => setMfaCode(e.target.value)}
              required
              autoFocus
            />
          </div>

          <button type="submit" className={styles.primaryBtn} disabled={submitting}>
            {submitting ? 'Verifying...' : 'Verify and log in'}
          </button>

          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => {
              setMfaChallengeToken('');
              setMfaCode('');
              setError('');
            }}
          >
            Back to password login
          </button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Log in to continue" subtitle="Access your boards and workflows">
      {error && (
        <div className={styles.alertError} role="alert">
          {error}
        </div>
      )}

      <form className={styles.form} onSubmit={handleSubmit} noValidate>
        <div className={styles.field}>
          <label htmlFor="login-email" className={styles.label}>
            Email
          </label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            className={styles.input}
            placeholder="name@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="login-password" className={styles.label}>
            Password
          </label>
          <div className={styles.inputWrap}>
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              className={`${styles.input} ${styles.inputWithIcon}`}
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className={styles.eyeBtn}
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <button type="submit" className={styles.primaryBtn} disabled={submitting}>
          {submitting ? 'Logging in...' : 'Log in'}
        </button>
      </form>

      <div className={styles.divider}>or</div>

      <button type="button" className={styles.googleBtn} onClick={handleGoogleClick}>
        <GoogleLogo />
        <span>Continue with Google</span>
      </button>
      {!googleAuthEnabled && (
        <p className={styles.googleNote}>
          Google OAuth becomes active once credentials are configured in <code>.env</code>.
        </p>
      )}

      <div className={styles.linksRow}>
        <Link to="/forgot-password">Can&apos;t log in?</Link>
        <span className={styles.dot} aria-hidden="true">
          &bull;
        </span>
        <Link to="/register">Create an account</Link>
      </div>
    </AuthLayout>
  );
}
