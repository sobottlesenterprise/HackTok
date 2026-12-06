import { expoClient } from '@better-auth/expo/client';
import { createAuthClient } from 'better-auth/react';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { API_URL } from './config';

const isWeb = Platform.OS === 'web';

/**
 * Better Auth client. On the web the session is an HttpOnly cookie; in the native app the
 * Expo plugin keeps it in the phone's secure storage and handles the sign-in browser window.
 */
export const authClient = createAuthClient({
  baseURL: API_URL,
  fetchOptions: { credentials: 'include' },
  plugins: isWeb
    ? []
    : [expoClient({ scheme: 'hacktok', storagePrefix: 'hacktok', storage: SecureStore })],
});

/** The session cookie to send with API calls from the native app (the browser does this on web). */
export async function sessionCookie(): Promise<string | null> {
  if (isWeb) return null;
  const client = authClient as unknown as { getCookie?: () => string | Promise<string> };
  return (await client.getCookie?.()) || null;
}

export function signInWithHackClub() {
  const callbackURL = isWeb ? `${window.location.origin}/` : '/';
  return authClient.signIn.social({ provider: 'hackclub', callbackURL });
}

export function signOut() {
  return authClient.signOut();
}
