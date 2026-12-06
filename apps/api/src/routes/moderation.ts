import { post, report, user } from '@hacktok/db';
import { LIMITS, ModerationAction, NewReport, type ReportedPost } from '@hacktok/shared';
import { count, desc, eq, inArray, max } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { type AppEnv, type Ctx, notFound, requireUser, signedIn, validate } from '../context';
import { authorCols, findVisiblePost, isAdmin, shapeRows } from './posts';

function requireAdmin(c: Ctx) {
  const viewer = requireUser(c);
  if (!isAdmin(c)) throw new HTTPException(403, { message: 'Only moderators can do that' });
  return viewer;
}

export const moderation = new Hono<AppEnv>()
  /** Anyone signed in can report a post once. Enough reports hide it until a moderator decides. */
  .post('/posts/:id/report', signedIn, validate('json', NewReport), async (c) => {
    const viewer = requireUser(c);
    const { post: p } = await findVisiblePost(c, c.req.param('id'));
    if (p.authorId === viewer.id) {
      throw new HTTPException(400, { message: 'You cannot report your own post' });
    }
    const { reason } = c.req.valid('json');
    const db = c.get('db');
    await db
      .insert(report)
      .values({ userId: viewer.id, postId: p.id, reason })
      .onConflictDoUpdate({ target: [report.userId, report.postId], set: { reason } });

    const reports = await db
      .select({ n: count() })
      .from(report)
      .where(eq(report.postId, p.id))
      .get();
    if ((reports?.n ?? 0) >= LIMITS.reportsToHide && p.status === 'live') {
      await db.update(post).set({ status: 'hidden' }).where(eq(post.id, p.id));
    }
    return c.json({ reported: true });
  })

  /** Reported posts, most reported first, with what people said. */
  .get('/admin/reports', async (c) => {
    requireAdmin(c);
    const db = c.get('db');
    const rows = await db
      .select({
        post,
        author: authorCols,
        reportCount: count(report.userId),
        last: max(report.createdAt),
      })
      .from(report)
      .innerJoin(post, eq(report.postId, post.id))
      .innerJoin(user, eq(post.authorId, user.id))
      .groupBy(post.id)
      .orderBy(desc(count(report.userId)), desc(max(report.createdAt)))
      // D1 allows 100 bound values per query; shapeRows looks these ids up in one IN (...).
      .limit(50);

    const ids = rows.map((r) => r.post.id);
    const reasons = ids.length
      ? await db
          .select({ postId: report.postId, reason: report.reason })
          .from(report)
          .where(inArray(report.postId, ids))
          .orderBy(desc(report.createdAt))
      : [];
    const shaped = await shapeRows(c, rows);

    const body: ReportedPost[] = rows.map((r, i) => ({
      post: shaped[i] as ReportedPost['post'],
      status: r.post.status,
      reportCount: r.reportCount,
      reasons: reasons.filter((x) => x.postId === r.post.id).map((x) => x.reason),
    }));
    return c.json({ reports: body });
  })

  /** Hide a post, or put it back in the feed. Putting it back clears its reports. */
  .post('/admin/posts/:id/status', validate('json', ModerationAction), async (c) => {
    requireAdmin(c);
    const { status } = c.req.valid('json');
    const db = c.get('db');
    const id = c.req.param('id');
    const existing = await db
      .select({ status: post.status })
      .from(post)
      .where(eq(post.id, id))
      .get();
    if (!existing) throw notFound('Post');
    if (existing.status === 'pending') {
      throw new HTTPException(409, { message: 'This post has not been published yet' });
    }
    await db.batch([
      db.update(post).set({ status }).where(eq(post.id, id)),
      ...(status === 'live' ? [db.delete(report).where(eq(report.postId, id))] : []),
    ]);
    return c.json({ status });
  });
