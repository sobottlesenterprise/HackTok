import { post } from '@hacktok/db';
import { LIMITS } from '@hacktok/shared';
import { and, eq, lt } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import type { Env } from './env';

const BATCH = 100;

/**
 * Deletes posts that were started but never published (the app closed mid-upload, say),
 * along with any files that did arrive. Runs from the daily cron; returns how many it removed.
 */
export async function cleanupPendingPosts(env: Env, now = Date.now()): Promise<number> {
  const db = drizzle(env.DB);
  const cutoff = new Date(now - LIMITS.pendingHours * 3_600_000);
  let removed = 0;

  for (;;) {
    const stale = await db
      .select({ id: post.id })
      .from(post)
      .where(and(eq(post.status, 'pending'), lt(post.createdAt, cutoff)))
      .limit(BATCH);
    if (stale.length === 0) break;

    for (const { id } of stale) {
      // List by prefix rather than trusting the row, so stray files go too.
      let cursor: string | undefined;
      do {
        const listed = await env.MEDIA.list({ prefix: `posts/${id}/`, cursor });
        if (listed.objects.length) await env.MEDIA.delete(listed.objects.map((o) => o.key));
        cursor = listed.truncated ? listed.cursor : undefined;
      } while (cursor);
      await db.delete(post).where(and(eq(post.id, id), eq(post.status, 'pending')));
      removed++;
    }
    if (stale.length < BATCH) break;
  }
  return removed;
}
