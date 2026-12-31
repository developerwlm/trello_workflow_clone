import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import notificationApi from '../api/notificationApi';
import useAuth from '../hooks/useAuth';

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(true);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = useCallback(
    async (filterUnreadOnly = unreadOnly, { silent = false } = {}) => {
      if (!isAuthenticated) {
        setNotifications([]);
        setUnreadCount(0);
        return;
      }

      if (!silent) {
        setLoading(true);
      }
      try {
        const data = await notificationApi.getNotifications(filterUnreadOnly);
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      } catch {
        // Ignore transient background fetch errors
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [isAuthenticated, unreadOnly]
  );

  useEffect(() => {
    if (!isAuthenticated) {
      setNotifications([]);
      setUnreadCount(0);
      return undefined;
    }

    fetchNotifications(unreadOnly);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchNotifications(unreadOnly, { silent: true });
    }, 30000);

    return () => clearInterval(interval);
  }, [isAuthenticated, unreadOnly, fetchNotifications]);

  const markAsRead = useCallback(async (notificationId) => {
    try {
      await notificationApi.markRead(notificationId);
      let decremented = false;
      setNotifications((prev) =>
        prev.map((n) => {
          if (n._id === notificationId) {
            if (!n.isRead) decremented = true;
            return { ...n, isRead: true };
          }
          return n;
        })
      );
      setUnreadCount((prev) => (decremented ? Math.max(0, prev - 1) : prev));
    } catch {
      // No-op on transient error
    }
  }, []);

  const markAllRead = useCallback(async () => {
    try {
      await notificationApi.markAllRead();
      setNotifications((prev) =>
        unreadOnly ? [] : prev.map((n) => ({ ...n, isRead: true }))
      );
      setUnreadCount(0);
    } catch {
      // No-op on transient error
    }
  }, [unreadOnly]);

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      unreadOnly,
      loading,
      setUnreadOnly,
      fetchNotifications,
      markAsRead,
      markAllRead,
    }),
    [
      notifications,
      unreadCount,
      unreadOnly,
      loading,
      fetchNotifications,
      markAsRead,
      markAllRead,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}
