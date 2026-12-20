import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setActiveOrganizationHeader } from '../api/client.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [activeOrg, setActiveOrg] = useState(null);
  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadSession = useCallback(async () => {
    try {
      const data = await apiFetch('/api/auth/me');
      setUser(data.user);
      setActiveOrg(data.activeOrganization);
      setOrganizations(data.organizations || []);
      setActiveOrganizationHeader(data.activeOrganization?.id);
    } catch {
      setUser(null);
      setActiveOrg(null);
      setOrganizations([]);
      setActiveOrganizationHeader(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const setAuthenticated = useCallback((data) => {
    setUser(data.user);
    setActiveOrg(data.activeOrganization);
    setOrganizations(data.organizations || []);
    setActiveOrganizationHeader(data.activeOrganization?.id);
  }, []);

  const switchOrganization = useCallback(
    async (orgId) => {
      setActiveOrganizationHeader(orgId);
      await loadSession();
    },
    [loadSession]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      setActiveOrg(null);
      setOrganizations([]);
      setActiveOrganizationHeader(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        activeOrg,
        organizations,
        loading,
        isAuthenticated: Boolean(user),
        refreshSession: loadSession,
        setAuthenticated,
        switchOrganization,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
