import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { DEFAULT_SERVER_URL } from '../config/env';
import type { MobileSession } from '../types/models';

const SESSION_KEY = 'vanshavali.session.v1';
const SERVER_URL_KEY = 'vanshavali.server_url';
const AUTO_UPDATE_KEY = 'vanshavali.auto_update';

async function readSecure(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return AsyncStorage.getItem(key);
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return AsyncStorage.getItem(key);
  }
}

async function writeSecure(key: string, value: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (value === null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, value);
    return;
  }
  try {
    if (value === null) await SecureStore.deleteItemAsync(key);
    else await SecureStore.setItemAsync(key, value);
  } catch {
    if (value === null) await AsyncStorage.removeItem(key);
    else await AsyncStorage.setItem(key, value);
  }
}

export async function loadStoredSession(): Promise<MobileSession | null> {
  const raw = await readSecure(SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<MobileSession>;
    if (!parsed || typeof parsed.accessToken !== 'string' || typeof parsed.userId !== 'number') {
      return null;
    }
    return parsed as MobileSession;
  } catch {
    return null;
  }
}

export async function saveStoredSession(session: MobileSession | null): Promise<void> {
  await writeSecure(SESSION_KEY, session ? JSON.stringify(session) : null);
}

export async function loadServerUrl(): Promise<string> {
  const raw = await AsyncStorage.getItem(SERVER_URL_KEY);
  return raw && /^https?:\/\//i.test(raw) ? raw.replace(/\/+$/, '') : DEFAULT_SERVER_URL;
}

export async function saveServerUrl(url: string): Promise<string> {
  const clean = url.trim().replace(/\/+$/, '') || DEFAULT_SERVER_URL;
  await AsyncStorage.setItem(SERVER_URL_KEY, clean);
  return clean;
}

export async function loadAutoUpdateEnabled(): Promise<boolean> {
  const raw = await AsyncStorage.getItem(AUTO_UPDATE_KEY);
  return raw !== 'false';
}

export async function saveAutoUpdateEnabled(enabled: boolean): Promise<void> {
  await AsyncStorage.setItem(AUTO_UPDATE_KEY, enabled ? 'true' : 'false');
}
