import Constants from 'expo-constants';
import { Platform } from 'react-native';

export const DEFAULT_SERVER_URL = 'https://vanshavali.runasp.net';

export const APP_CONFIG = {
  serverUrl: DEFAULT_SERVER_URL,
  otaUpdatesUrl: `${DEFAULT_SERVER_URL}/api/v1/mobile/updates`,
  versionCheckUrl: `${DEFAULT_SERVER_URL}/api/v1/mobile/version`,
  appVersion: Constants.expoConfig?.version ?? '1.1.0',
  runtimeVersion:
    typeof Constants.expoConfig?.runtimeVersion === 'string'
      ? Constants.expoConfig.runtimeVersion
      : Constants.expoConfig?.version ?? '1.1.0',
  androidVersionCode: Number(Constants.expoConfig?.android?.versionCode ?? 2),
  iosBuildNumber: Number(Constants.expoConfig?.ios?.buildNumber ?? 2),
  platform: Platform.OS === 'ios' ? ('ios' as const) : ('android' as const),
};
