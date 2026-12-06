import * as Sentry from '@sentry/cloudflare';
import { app } from './app';
import { cleanupPendingPosts } from './cleanup';
import type { Env } from './env';

// Crash reporting: only on when the SENTRY_DSN secret is set, so dev and tests send nothing.
export default Sentry.withSentry(
  (env: Env) =>
    env.SENTRY_DSN
      ? {
          dsn: env.SENTRY_DSN,
          environment: env.SENTRY_ENVIRONMENT ?? 'production',
          // Errors only: no performance tracing. Personal data (IPs, cookies) is off by default.
          tracesSampleRate: 0,
        }
      : undefined,
  {
    fetch: app.fetch,
    // Daily job (see "triggers" in wrangler.jsonc).
    async scheduled(_controller, env, ctx) {
      ctx.waitUntil(
        cleanupPendingPosts(env).then((n) =>
          console.log(`cleanup: removed ${n} unpublished posts`),
        ),
      );
    },
  } satisfies ExportedHandler<Env>,
);
