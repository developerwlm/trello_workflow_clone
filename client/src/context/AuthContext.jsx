import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import authApi from '../api/authApi';
import securityApi from '../api/securityApi';
import userApi from '../api/userApi';
import { registerSessionExpiredHandler } from '../api/axios';
import {
  clearPendingTheme,
  getPendingTheme,
  normalizeTheme,
  useTheme,
} from './ThemeContext';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const { setTheme } = useTheme();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [googleAuthEnabled, setGoogleAuthEnabled] = useState(false);

  const syncUserTheme = useCallback(
    (u) => {
      const pending = getPendingTheme();
      if (pending) {
        setTheme(pending);
        if (u) {
          userApi
            .updatePreferences({ theme: pending })
            .then((updated) => {
              clearPendingTheme();
              setUser(updated);
            })
            .catch(() => {
              // Keep local pending theme active across reloads until backend sync succeeds
            });
        }
        return;
      }

      const prefTheme = normalizeTheme(u?.preferences?.theme);
      if (prefTheme) {
        setTheme(prefTheme);
      }
    },
    [setTheme]
  );

  const refreshUser = useCallback(async () => {
    try {
      const currentUser = await authApi.getMe();
      setUser(currentUser);
      syncUserTheme(currentUser);
      return currentUser;
    } catch {
      setUser(null);
      return null;
    }
  }, [syncUserTheme]);

  useEffect(() => {
    registerSessionExpiredHandler(() => {
      setUser(null);
    });

    let active = true;

    async function bootstrap() {
      try {
        const [providersResult, sessionResult] = await Promise.allSettled([
          authApi.getProviders(),
          authApi.getSession(),
        ]);

        if (!active) return;

        if (providersResult.status === 'fulfilled') {
          setGoogleAuthEnabled(Boolean(providersResult.value?.google));
        }

        if (sessionResult.status === 'fulfilled') {
          const session = sessionResult.value;
          if (session?.authenticated && session?.user) {
            setUser(session.user);
            syncUserTheme(session.user);
          } else if (session?.hasRefreshCookie) {
            try {
              const refreshedUser = await authApi.getMe();
              if (active) {
                setUser(refreshedUser);
                syncUserTheme(refreshedUser);
              }
            } catch {
              if (active) setUser(null);
            }
          } else {
            setUser(null);
          }
        } else {
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    bootstrap();

    return () => {
      active = false;
    };
  }, [syncUserTheme]);

  const login = useCallback(
    async (credentials) => {
      const result = await authApi.login(credentials);
      if (result?.mfaRequired) {
        return result;
      }
      setUser(result);
      syncUserTheme(result);
      return result;
    },
    [syncUserTheme]
  );

  const completeMfaLogin = useCallback(
    async (payload) => {
      const loggedInUser = await securityApi.verifyMfaLogin(payload);
      setUser(loggedInUser);
      syncUserTheme(loggedInUser);
      return loggedInUser;
    },
    [syncUserTheme]
  );

  const register = useCallback(
    async (payload) => {
      const createdUser = await authApi.register(payload);
      setUser(createdUser);
      syncUserTheme(createdUser);
      return createdUser;
    },
    [syncUserTheme]
  );

  const logout = useCallback(async () => {
    clearPendingTheme();
    try {
      await authApi.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      googleAuthEnabled,
      isAuthenticated: Boolean(user),
      setUser,
      login,
      completeMfaLogin,
      register,
      logout,
      refreshUser,
    }),
    [user, loading, googleAuthEnabled, login, completeMfaLogin, register, logout, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
