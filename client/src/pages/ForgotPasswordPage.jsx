import { useState } from 'react';
import { Link } from 'react-router-dom';
import authApi from '../api/authApi';
import { getApiErrorMessage } from '../api/axios';
import AuthLayout from '../components/AuthLayout';
import styles from './AuthPages.module.css';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedMessage, setSubmittedMessage] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await authApi.forgotPassword({ email: trimmedEmail });
      setSubmittedMessage(
        res.message ||
          'If an account with that email exists, a password reset link has been sent.'
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to request password reset.'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Can't log in?"
      subtitle="Enter your email and we will send a single-use recovery link"
    >
      {error && (
        <div className={styles.alertError} role="alert">
          {error}
        </div>
      )}

      {submittedMessage ? (
        <>
          <div className={styles.alertSuccess} role="status">
            {submittedMessage}
          </div>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => {
              setSubmittedMessage('');
              setError('');
            }}
          >
            Send another recovery link
          </button>
        </>
      ) : (
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <div className={styles.field}>
            <label htmlFor="forgot-email" className={styles.label}>
              Email address
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              className={styles.input}
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <button type="submit" className={styles.primaryBtn} disabled={submitting}>
            {submitting ? 'Sending recovery link...' : 'Send recovery link'}
          </button>
        </form>
      )}

      <div className={styles.linksRow}>
        <Link to="/login">Return to log in</Link>
      </div>
    </AuthLayout>
  );
}
