import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getSession, loginShop, registerShop, logoutShop, fetchInstanceStatus, hasApiKey } from '../api/cloudAuth';
import { clearDataCache } from '../store/dataStore';

const AuthContext = createContext(null);

/** The session with the server's latest word on approval, blocking and the license. */
const withStatus = (prev, s) => prev && {
  ...prev, approval_status: s.approval_status, store_name: s.store_name || prev.store_name, cloud_blocked: s.cloud_blocked, block_reason: s.block_reason || '',
  license_plan: s.license_plan ?? prev.license_plan, license_expiry: s.license_expiry !== undefined ? s.license_expiry : prev.license_expiry, license_revoked: !!s.license_revoked,
};

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => getSession());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!hasApiKey()) {
      setLoading(false);
      return;
    }
    fetchInstanceStatus()
      .then((status) => {
        setSession((prev) => withStatus(prev, status));
      })
      .catch((err) => {
        // No internet or a server problem is not a sign-out: keep the shop open with what is saved here.
        const status = err?.response?.status;
        if (status === 403) { // blocked by OsaTech
          setSession((prev) => (prev ? { ...prev, approval_status: 'blocked', block_reason: err.response.data?.message || '' } : prev));
          return;
        }
        if (status !== 401) return;
        // Same clean-up as a manual sign-out: the cached data and sync position belong to this account.
        clearDataCache().catch(() => {});
        logoutShop();
        setSession(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (mobile, password) => {
    const s = await loginShop({ mobile, password });
    // Never start from a cache left by another account (or an expired session): its sync position
    // would skip this shop's history and every page would show zero.
    await clearDataCache().catch(() => {});
    setSession(s);
    return s;
  }, []);

  const register = useCallback(async (payload) => {
    const s = await registerShop(payload);
    await clearDataCache().catch(() => {});
    setSession(s);
    return s;
  }, []);

  // Sign-out leaves nothing of this shop behind: the local database is emptied (awaited), every
  // shop key is removed, and the page reloads so no data stays in memory for the next account.
  const logout = useCallback(async () => {
    await clearDataCache().catch(() => {});
    logoutShop();
    setSession(null);
    window.location.replace('/login');
  }, []);

  const refreshStatus = useCallback(async () => {
    const status = await fetchInstanceStatus();
    setSession((prev) => withStatus(prev, status));
    return status;
  }, []);

  return (
    <AuthContext.Provider value={{ user: session, loading, login, register, logout, refreshStatus }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
