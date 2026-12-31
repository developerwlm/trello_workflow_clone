import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useToast, useToastState } from '../context/ToastContext';
import styles from './ToastContainer.module.css';

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

export default function ToastContainer() {
  const toasts = useToastState();
  const { dismissToast } = useToast();

  if (toasts.length === 0) return null;

  return (
    <div className={styles.container} role="region" aria-label="Notifications">
      {toasts.map((toast) => {
        const Icon = ICONS[toast.type] || Info;
        return (
          <div
            key={toast.id}
            role="status"
            aria-live="polite"
            className={`${styles.toast} ${styles[toast.type] || ''}`}
          >
            <Icon size={16} aria-hidden="true" />
            <span className={styles.message}>{toast.message}</span>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={() => dismissToast(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
