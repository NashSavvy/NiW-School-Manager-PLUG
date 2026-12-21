import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CentralUser } from '../domain/central';

interface CentralAuthContextValue {
  user: CentralUser | null;
  loading: boolean;
  refreshSession: () => Promise<CentralUser | null>;
  logout: () => Promise<void>;
}

const CentralAuthContext = createContext<CentralAuthContextValue | null>(null);

export function CentralAuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CentralUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const response = await fetch('/api/central/auth/session', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const payload = await response.json().catch(() => ({})) as { ok?: boolean; user?: CentralUser };
      if (!response.ok || payload.ok !== true || !payload.user) {
        setUser(null);
        return null;
      }
      setUser(payload.user);
      return payload.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    const csrf = document.cookie.split(';').map((value) => value.trim()).find((value) => value.startsWith('niw_central_csrf='));
    let csrfValue = csrf ? csrf.slice('niw_central_csrf='.length) : '';
    try { csrfValue = decodeURIComponent(csrfValue); } catch { /* retain raw value */ }
    await fetch('/api/central/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-Niw-Csrf-Token': csrfValue },
    });
    setUser(null);
    window.location.assign('/control-centre/login');
  }, []);

  useEffect(() => {
    void refreshSession();
    const onExpired = () => {
      setUser(null);
      window.location.assign('/control-centre/login');
    };
    window.addEventListener('niw:central-session-expired', onExpired);
    return () => window.removeEventListener('niw:central-session-expired', onExpired);
  }, [refreshSession]);

  const value = useMemo(() => ({ user, loading, refreshSession, logout }), [user, loading, refreshSession, logout]);
  return <CentralAuthContext.Provider value={value}>{children}</CentralAuthContext.Provider>;
}

export function useCentralAuth() {
  const context = useContext(CentralAuthContext);
  if (!context) throw new Error('useCentralAuth must be used within CentralAuthProvider.');
  return context;
}
