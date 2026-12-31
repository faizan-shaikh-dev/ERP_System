import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setCsrfToken, setUnauthorizedHandler } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [recovery, setRecovery] = useState({ unusedRecoveryCodes: 0, emailOtpConfigured: false });
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest('/api/auth/me', {
        skipUnauthorizedHandler: true,
      });
      if (data.csrfToken) {
        setCsrfToken(data.csrfToken);
      }
      setUser(data.user);
      setRecovery(data.recovery ?? { unusedRecoveryCodes: 0, emailOtpConfigured: false });
    } catch {
      setUser(null);
      setRecovery({ unusedRecoveryCodes: 0, emailOtpConfigured: false });
      setCsrfToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setCsrfToken(null);
    });
    void refreshUser();
    return () => setUnauthorizedHandler(null);
  }, [refreshUser]);

  const login = useCallback(async (username, password) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { username, password },
      skipUnauthorizedHandler: true,
    });
    setCsrfToken(data.csrfToken);
    setUser(data.user);
    void refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST', skipUnauthorizedHandler: true });
    } finally {
      setCsrfToken(null);
      setUser(null);
      setRecovery({ unusedRecoveryCodes: 0, emailOtpConfigured: false });
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, recovery, setUser, setRecovery, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
