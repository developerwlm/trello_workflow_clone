import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import authApi from '../api/authApi';
import { getApiErrorMessage } from '../api/axios';
import AuthLayout from '../components/AuthLayout';
import { useToast } from '../context/ToastContext';
import useAuth from '../hooks/useAuth';
import styles from './AuthPages.module.css';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const navigate = useNavigate();
  const toast = useToast();
  const { setUser } = useAuth();
  const redirectTimerRef = useRef(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!token) {
      setError('Missing password reset token. Please request a new reset link.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await authApi.resetPassword({ token, password });
      setUser(null);
      setDone(true);
      toast.success('Password updated! You can now log in.');
      redirectTimerRef.current = setTimeout(() => navigate('/login', { replace: true }), 1500);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to reset password.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Set a new password" subtitle="Choose a strong password for your account">
      {!token && !done && !error && (
        <div className={styles.alertError} role="alert">
          Missing or invalid reset link. Please request a new password reset email.
        </div>
      )}

      {error && (
        <div className={styles.alertError} role="alert">
          {error}
        </div>
      )}

      {done ? (
        <div className={styles.alertSuccess} role="status">
          Your password has been reset. Redirecting to login...
        </div>
      ) : (
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <div className={styles.field}>
            <label htmlFor="reset-password" className={styles.label}>
              New password
            </label>
            <div className={styles.inputWrap}>
              <input
                id="reset-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                className={`${styles.input} ${styles.inputWithIcon}`}
                placeholder="At least 8 characters"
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

          <div className={styles.field}>
            <label htmlFor="reset-confirm" className={styles.label}>
              Confirm new password
            </label>
            <input
              id="reset-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              className={styles.input}
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className={styles.primaryBtn} disabled={submitting}>
            {submitting ? 'Updating password...' : 'Reset password'}
          </button>
        </form>
      )}

      <div className={styles.linksRow}>
        <Link to="/login">Back to log in</Link>
      </div>
    </AuthLayout>
  );
}
