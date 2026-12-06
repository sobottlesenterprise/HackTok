import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

// Browsers only autoplay muted video, so the web starts muted. One setting for the whole feed.
let muted = Platform.OS === 'web';
const listeners = new Set<() => void>();

export function setMuted(value: boolean) {
  muted = value;
  for (const l of listeners) l();
}

export function useMuted() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => muted,
  );
}
