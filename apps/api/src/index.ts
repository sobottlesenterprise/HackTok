import { app } from './app';
import { cleanupPendingPosts } from './cleanup';
import type { Env } from './env';

export default {
  fetch: app.fetch,
  // Daily job (see "triggers" in wrangler.jsonc).
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(
      cleanupPendingPosts(env).then((n) => console.log(`cleanup: removed ${n} unpublished posts`)),
    );
  },
} satisfies ExportedHandler<Env>;
