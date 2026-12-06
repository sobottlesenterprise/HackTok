import type { Href } from 'expo-router';

/**
 * The feed. Typed routes list the tab as /index or /(tabs)/index, but its real URL is /,
 * which is what the address bar should show on web.
 */
export const HOME = '/' as Href;
