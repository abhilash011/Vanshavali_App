import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  applyUpdateNow,
  checkAndFetchUpdatesFromServer,
  getInstalledBuildInfo,
  type UpdateCheckOutcome,
} from '../services/updater';
import { loadAutoUpdateEnabled, saveAutoUpdateEnabled } from '../services/sessionStorage';

type UpdateContextValue = {
  autoUpdateEnabled: boolean;
  setAutoUpdateEnabled: (enabled: boolean) => Promise<void>;
  checking: boolean;
  applying: boolean;
  outcome: UpdateCheckOutcome | null;
  installedInfo: ReturnType<typeof getInstalledBuildInfo>;
  bannerDismissed: boolean;
  dismissBanner: () => void;
  checkNow: () => Promise<UpdateCheckOutcome>;
  installNow: () => Promise<void>;
};

const UpdateContext = createContext<UpdateContextValue | null>(null);

export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const [autoUpdateEnabled, setAutoUpdateState] = useState(true);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [outcome, setOutcome] = useState<UpdateCheckOutcome | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const lastCheckRef = useRef<number>(0);

  const checkNow = useCallback(async (forceAutoDownload?: boolean) => {
    setChecking(true);
    try {
      const enabled = forceAutoDownload ?? autoUpdateEnabled;
      const result = await checkAndFetchUpdatesFromServer(enabled);
      lastCheckRef.current = Date.now();
      setOutcome(result);
      if (result.otaReadyToReload || result.serverStatus?.updateAvailable) {
        setBannerDismissed(false);
      }
      return result;
    } finally {
      setChecking(false);
    }
  }, [autoUpdateEnabled]);

  useEffect(() => {
    void loadAutoUpdateEnabled().then((enabled) => {
      setAutoUpdateState(enabled);
      void checkNow(enabled);
    });
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && autoUpdateEnabled && Date.now() - lastCheckRef.current > 60_000) {
        void checkNow(autoUpdateEnabled);
      }
    });
    return () => sub.remove();
  }, [autoUpdateEnabled, checkNow]);

  const setAutoUpdateEnabled = useCallback(async (enabled: boolean) => {
    setAutoUpdateState(enabled);
    await saveAutoUpdateEnabled(enabled);
  }, []);

  const installNow = useCallback(async () => {
    const active = outcome ?? (await checkNow(true));
    setApplying(true);
    try {
      await applyUpdateNow(active);
    } finally {
      setApplying(false);
    }
  }, [outcome, checkNow]);

  return (
    <UpdateContext.Provider
      value={{
        autoUpdateEnabled,
        setAutoUpdateEnabled,
        checking,
        applying,
        outcome,
        installedInfo: getInstalledBuildInfo(),
        bannerDismissed,
        dismissBanner: () => setBannerDismissed(true),
        checkNow: () => checkNow(),
        installNow,
      }}
    >
      {children}
    </UpdateContext.Provider>
  );
}

export function useAppUpdates(): UpdateContextValue {
  const ctx = useContext(UpdateContext);
  if (!ctx) throw new Error('useAppUpdates must be used within UpdateProvider');
  return ctx;
}
