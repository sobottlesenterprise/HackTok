import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the API lives.
 * - EXPO_PUBLIC_API_URL wins when set (production native builds).
 * - Web in production is served by the API Worker itself, so it's the same origin.
 * - In development: localhost:8787 on the web, and the dev machine's LAN address on a phone.
 */
function apiUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return 'http://localhost:8787';
    const { hostname, port, origin } = window.location;
    return port === '8081' ? `http://${hostname}:8787` : origin;
  }
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:8787`;
}

export const API_URL = apiUrl();

/** Public address of the web app, used in share links. */
export const WEB_URL =
  process.env.EXPO_PUBLIC_WEB_URL?.replace(/\/$/, '') ??
  (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : API_URL);
