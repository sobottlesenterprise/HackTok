import { app } from './app';
import type { Env } from './env';

export default {
  fetch: app.fetch,
  // Daily job (see "triggers" in wrangler.jsonc). Phase 2 adds cleanup of abandoned uploads.
  async scheduled(_controller, _env, _ctx) {},
} satisfies ExportedHandler<Env>;
