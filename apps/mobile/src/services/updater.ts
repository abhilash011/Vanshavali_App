import * as Application from 'expo-application';
import * as Updates from 'expo-updates';
import { Linking, Platform } from 'react-native';
import { APP_CONFIG } from '../config/env';
import type { ServerVersionStatus } from '../types/models';
import { getApiBaseUrl } from './apiClient';

export type UpdateCheckOutcome = {
  checkedAtIso: string;
  serverStatus: ServerVersionStatus | null;
  otaReadyToReload: boolean;
  otaIsAvailable: boolean;
  otaError: string | null;
  nativeUpdateUrl: string | null;
  statusMessage: string;
};

export function getInstalledBuildInfo() {
  return {
    appVersion: Application.nativeApplicationVersion ?? APP_CONFIG.appVersion,
    buildNumber: Application.nativeBuildVersion ?? String(Platform.OS === 'ios' ? APP_CONFIG.iosBuildNumber : APP_CONFIG.androidVersionCode),
    runtimeVersion: Updates.runtimeVersion ?? APP_CONFIG.runtimeVersion,
    updateId: Updates.updateId ?? null,
    isEmbeddedLaunch: Updates.isEmbeddedLaunch,
    channel: Updates.channel || 'production',
    serverUrl: getApiBaseUrl(),
  };
}

/**
 * Checks both the ASP.NET Core Version Manifest (/api/v1/mobile/version)
 * and Expo Updates Protocol v1 (/api/v1/mobile/updates) hosted at
 * https://vanshavali.runasp.net/ for Android & iOS updates.
 */
export async function checkAndFetchUpdatesFromServer(autoDownloadOta: boolean): Promise<UpdateCheckOutcome> {
  const info = getInstalledBuildInfo();
  const baseUrl = getApiBaseUrl();
  const params = new URLSearchParams({
    platform: APP_CONFIG.platform,
    currentVersion: info.appVersion,
    runtimeVersion: info.runtimeVersion,
    currentUpdateId: info.updateId ?? '',
    buildNumber: info.buildNumber,
  });

  let serverStatus: ServerVersionStatus | null = null;
  try {
    const res = await fetch(`${baseUrl}/api/v1/mobile/version?${params.toString()}`, {
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache' },
    });
    if (res.ok) {
      serverStatus = (await res.json()) as ServerVersionStatus;
    }
  } catch {
    serverStatus = null;
  }

  let otaIsAvailable = Boolean(serverStatus?.otaUpdateAvailable);
  let otaReadyToReload = false;
  let otaError: string | null = null;

  if (Updates.isEnabled) {
    try {
      const check = await Updates.checkForUpdateAsync();
      if (check.isAvailable) {
        otaIsAvailable = true;
        if (autoDownloadOta) {
          const fetched = await Updates.fetchUpdateAsync();
          if (fetched.isNew) {
            otaReadyToReload = true;
          }
        }
      }
    } catch (err) {
      otaError = err instanceof Error ? err.message : 'OTA check skipped in development client.';
    }
  }

  const nativeUpdateUrl =
    serverStatus?.nativeUpdateAvailable
      ? APP_CONFIG.platform === 'ios'
        ? serverStatus.iosInstallUrl
        : serverStatus.androidDownloadUrl
      : null;

  let statusMessage = `You are up to date (v${info.appVersion}).`;
  if (otaReadyToReload) {
    statusMessage = `New update v${serverStatus?.latestVersion ?? info.appVersion} downloaded and ready to apply.`;
  } else if (otaIsAvailable) {
    statusMessage = `OTA update available from ${baseUrl}. Tap Install Update to fetch.`;
  } else if (serverStatus?.nativeUpdateAvailable) {
    statusMessage = `New app release v${serverStatus.latestVersion} is available for ${APP_CONFIG.platform.toUpperCase()}.`;
  } else if (!serverStatus) {
    statusMessage = `Could not reach update server (${baseUrl}).`;
  }

  return {
    checkedAtIso: new Date().toISOString(),
    serverStatus,
    otaReadyToReload,
    otaIsAvailable,
    otaError,
    nativeUpdateUrl,
    statusMessage,
  };
}

export async function applyUpdateNow(outcome: UpdateCheckOutcome): Promise<boolean> {
  if (outcome.otaReadyToReload && Updates.isEnabled) {
    await Updates.reloadAsync();
    return true;
  }
  if (outcome.otaIsAvailable && Updates.isEnabled) {
    const fetched = await Updates.fetchUpdateAsync();
    if (fetched.isNew) {
      await Updates.reloadAsync();
      return true;
    }
  }
  if (outcome.nativeUpdateUrl) {
    await Linking.openURL(outcome.nativeUpdateUrl);
    return true;
  }
  return false;
}
