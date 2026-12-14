import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '@/lib/api';
import type { AuthUser } from '@/types';
import { AuthContext } from '@/lib/auth-context';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const refresh = useCallback(async () => {
    try {
      const result = await api<{ user: AuthUser }>('/auth/me');
      setUser(result.user);
      setAuthError(null);
    } catch (error) {
      setUser(null);
      setAuthError(error instanceof ApiError && error.status === 401
        ? null
        : error instanceof Error ? error.message : 'Could not connect to the HRMS API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const result = await api<{ user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setUser(result.user);
    setAuthError(null);
    await queryClient.invalidateQueries();
    navigate('/dashboard', { replace: true });
  }, [navigate, queryClient]);

  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      setAuthError(null);
      queryClient.clear();
      navigate('/login', { replace: true });
    }
  }, [navigate, queryClient]);

  const value = useMemo(() => ({ user, loading, authError, login, logout }), [user, loading, authError, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
