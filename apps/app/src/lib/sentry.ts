import * as Sentry from '@sentry/react-native';

/**
 * Crash reporting. Sentry only starts when EXPO_PUBLIC_SENTRY_DSN is set (in eas.json or the
 * build environment), so local development and forks send nothing anywhere.
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

export const sentryEnabled = Boolean(dsn) && !__DEV__;

if (sentryEnabled) {
  Sentry.init({
    dsn,
    environment: process.env.EXPO_PUBLIC_ENVIRONMENT ?? 'production',
    // Crashes and errors only: no performance tracing, no session replay, no personal data.
    tracesSampleRate: 0,
    sendDefaultPii: false,
  });
}

/** Wraps the root component so render errors are reported (a no-op wrapper when Sentry is off). */
export const wrapRoot = Sentry.wrap;
