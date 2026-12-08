import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { DEFAULT_SERVER_URL } from '../config/env';
import type { MobileSession } from '../types/models';
import { configureApiClient, logoutMobile } from '../services/apiClient';
import {
  loadServerUrl,
  loadStoredSession,
  saveServerUrl,
  saveStoredSession,
} from '../services/sessionStorage';

type AuthContextValue = {
  session: MobileSession | null;
  serverUrl: string;
  initializing: boolean;
  setAuthenticated: (next: MobileSession) => Promise<void>;
  updateServerUrl: (url: string) => Promise<string>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<MobileSession | null>(null);
  const [serverUrl, setServerUrl] = useState<string>(DEFAULT_SERVER_URL);
  const [initializing, setInitializing] = useState(true);

  const handleUnauthorized = useCallback(() => {
    setSession(null);
    configureApiClient({ token: null });
    void saveStoredSession(null);
  }, []);

  useEffect(() => {
    configureApiClient({ onUnauthorized: handleUnauthorized });
    void Promise.all([loadServerUrl(), loadStoredSession()]).then(([url, storedSession]) => {
      setServerUrl(url);
      setSession(storedSession);
      configureApiClient({
        serverUrl: url,
        token: storedSession?.accessToken ?? null,
        onUnauthorized: handleUnauthorized,
      });
      setInitializing(false);
    });
  }, [handleUnauthorized]);

  const setAuthenticated = useCallback(async (next: MobileSession) => {
    setSession(next);
    configureApiClient({ token: next.accessToken });
    await saveStoredSession(next);
  }, []);

  const updateServerUrl = useCallback(async (url: string) => {
    const clean = await saveServerUrl(url);
    setServerUrl(clean);
    configureApiClient({ serverUrl: clean });
    return clean;
  }, []);

  const signOut = useCallback(async () => {
    await logoutMobile();
    setSession(null);
    configureApiClient({ token: null });
    await saveStoredSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, serverUrl, initializing, setAuthenticated, updateServerUrl, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
