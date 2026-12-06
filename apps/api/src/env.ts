/** Bindings and settings the Worker receives (see wrangler.jsonc and .dev.vars). */
export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  HACKCLUB_CLIENT_ID: string;
  HACKCLUB_CLIENT_SECRET: string;
  /** Comma-separated web origins allowed to call the API with cookies. */
  APP_ORIGINS: string;
  /** Optional: Sentry project address for crash reports. Unset = no reporting. */
  SENTRY_DSN?: string;
  /** "staging" or "production", shown on Sentry reports. */
  SENTRY_ENVIRONMENT?: string;
}
