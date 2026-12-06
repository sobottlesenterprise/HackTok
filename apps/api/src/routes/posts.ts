import { comment, like, post, user } from '@hacktok/db';
import { type FeedPage, FeedQuery, LIMITS, NewComment } from '@hacktok/shared';
import { and, asc, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { type AppEnv, type Ctx, notFound, requireUser, signedIn, validate } from '../context';
import { decodeNewCursor, decodeOffset, encodeNewCursor, HOT_CANDIDATES, hotScore } from '../feed';
import { shapeComment, shapePost } from '../serialize';

export const authorCols = {
  id: user.id,
  username: user.username,
  name: user.name,
  image: user.image,
  bio: user.bio,
  verificationStatus: user.verificationStatus,
};

export const origin = (c: Ctx) => new URL(c.req.url).origin;
export const isAdmin = (c: Ctx) => c.get('user')?.role === 'admin';

/** A post the viewer may see: live, or their own, or any post for an admin. */
export async function findVisiblePost(c: Ctx, id: string) {
  const row = await c
    .get('db')
    .select({ post, author: authorCols })
    .from(post)
    .innerJoin(user, eq(post.authorId, user.id))
    .where(eq(post.id, id))
    .get();
  const viewer = c.get('user');
  if (!row) throw notFound('Post');
  if (row.post.status !== 'live' && row.post.authorId !== viewer?.id && !isAdmin(c)) {
    throw notFound('Post');
  }
  return row;
}

export async function likedSet(c: Ctx, postIds: string[]) {
  const viewer = c.get('user');
  if (!viewer || postIds.length === 0) return new Set<string>();
  const rows = await c
    .get('db')
    .select({ postId: like.postId })
    .from(like)
    .where(and(eq(like.userId, viewer.id), inArray(like.postId, postIds)));
  return new Set(rows.map((r) => r.postId));
}

const recountLikes = (postId: string) =>
  sql`(select count(*) from "like" where "like"."post_id" = ${postId})`;
const recountComments = (postId: string) =>
  sql`(select count(*) from "comment" where "comment"."post_id" = ${postId})`;

export const posts = new Hono<AppEnv>()
  // ---------- feed ----------
  .get('/posts', validate('query', FeedQuery), async (c) => {
    const q = c.req.valid('query');
    const db = c.get('db');
    const where = [eq(post.status, 'live')];
    if (q.program) where.push(eq(post.program, q.program));
    if (q.user) where.push(eq(user.username, q.user));

    const base = () =>
      db
        .select({ post, author: authorCols })
        .from(post)
        .innerJoin(user, eq(post.authorId, user.id));

    let rows: Awaited<ReturnType<ReturnType<typeof base>['all']>>;
    let nextCursor: string | null = null;

    if (q.sort === 'new') {
      const after = decodeNewCursor(q.cursor);
      if (after) {
        const older = or(
          lt(post.createdAt, after.createdAt),
          and(eq(post.createdAt, after.createdAt), lt(post.id, after.id)),
        );
        if (older) where.push(older);
      }
      rows = await base()
        .where(and(...where))
        .orderBy(desc(post.createdAt), desc(post.id))
        .limit(LIMITS.pageSize + 1)
        .all();
      if (rows.length > LIMITS.pageSize) {
        rows = rows.slice(0, LIMITS.pageSize);
        nextCursor = encodeNewCursor(rows[rows.length - 1]!.post);
      }
    } else {
      const offset = decodeOffset(q.cursor);
      const candidates = await base()
        .where(and(...where))
        .orderBy(desc(post.createdAt))
        .limit(HOT_CANDIDATES)
        .all();
      const now = Date.now();
      candidates.sort(
        (a, b) =>
          hotScore(b.post, now) - hotScore(a.post, now) || b.post.id.localeCompare(a.post.id),
      );
      rows = candidates.slice(offset, offset + LIMITS.pageSize);
      if (offset + LIMITS.pageSize < candidates.length)
        nextCursor = String(offset + LIMITS.pageSize);
    }

    const liked = await likedSet(
      c,
      rows.map((r) => r.post.id),
    );
    const viewerId = c.get('user')?.id ?? null;
    const body: FeedPage = {
      posts: rows.map((r) =>
        shapePost(r.post, r.author, {
          origin: origin(c),
          likedByMe: liked.has(r.post.id),
          viewerId,
        }),
      ),
      nextCursor,
    };
    return c.json(body);
  })

  // ---------- one post ----------
  .get('/posts/:id', async (c) => {
    const row = await findVisiblePost(c, c.req.param('id'));
    const liked = await likedSet(c, [row.post.id]);
    return c.json({
      post: shapePost(row.post, row.author, {
        origin: origin(c),
        likedByMe: liked.has(row.post.id),
        viewerId: c.get('user')?.id ?? null,
      }),
    });
  })

  .delete('/posts/:id', async (c) => {
    const viewer = requireUser(c);
    const { post: p } = await findVisiblePost(c, c.req.param('id'));
    if (p.authorId !== viewer.id && !isAdmin(c)) {
      throw new HTTPException(403, { message: 'You can only delete your own posts' });
    }
    const keys = [p.videoKey, p.thumbKey, ...p.slideKeys].filter((k): k is string => Boolean(k));
    if (keys.length) await c.env.MEDIA.delete(keys);
    await c.get('db').delete(post).where(eq(post.id, p.id));
    return c.body(null, 204);
  })

  // ---------- likes ----------
  .post('/posts/:id/like', async (c) => {
    const viewer = requireUser(c);
    const { post: p } = await findVisiblePost(c, c.req.param('id'));
    const db = c.get('db');
    await db.batch([
      db.insert(like).values({ userId: viewer.id, postId: p.id }).onConflictDoNothing(),
      db
        .update(post)
        .set({ likeCount: recountLikes(p.id) })
        .where(eq(post.id, p.id)),
    ]);
    const updated = await db
      .select({ likeCount: post.likeCount })
      .from(post)
      .where(eq(post.id, p.id))
      .get();
    return c.json({ likeCount: updated?.likeCount ?? 0, likedByMe: true });
  })

  .delete('/posts/:id/like', async (c) => {
    const viewer = requireUser(c);
    const { post: p } = await findVisiblePost(c, c.req.param('id'));
    const db = c.get('db');
    await db.batch([
      db.delete(like).where(and(eq(like.userId, viewer.id), eq(like.postId, p.id))),
      db
        .update(post)
        .set({ likeCount: recountLikes(p.id) })
        .where(eq(post.id, p.id)),
    ]);
    const updated = await db
      .select({ likeCount: post.likeCount })
      .from(post)
      .where(eq(post.id, p.id))
      .get();
    return c.json({ likeCount: updated?.likeCount ?? 0, likedByMe: false });
  })

  // ---------- shares ----------
  .post('/posts/:id/share', async (c) => {
    const { post: p } = await findVisiblePost(c, c.req.param('id'));
    const updated = await c
      .get('db')
      .update(post)
      .set({ shareCount: sql`${post.shareCount} + 1` })
      .where(eq(post.id, p.id))
      .returning({ shareCount: post.shareCount })
      .get();
    return c.json({ shareCount: updated?.shareCount ?? p.shareCount + 1 });
  })

  // ---------- comments ----------
  .get('/posts/:id/comments', async (c) => {
    const { post: p } = await findVisiblePost(c, c.req.param('id'));
    const rows = await c
      .get('db')
      .select({ comment, author: authorCols })
      .from(comment)
      .innerJoin(user, eq(comment.authorId, user.id))
      .where(eq(comment.postId, p.id))
      .orderBy(asc(comment.createdAt), asc(comment.id))
      .limit(500);
    const viewerId = c.get('user')?.id ?? null;
    return c.json({ comments: rows.map((r) => shapeComment(r.comment, r.author, viewerId)) });
  })

  .post('/posts/:id/comments', signedIn, validate('json', NewComment), async (c) => {
    const viewer = requireUser(c);
    const { post: p } = await findVisiblePost(c, c.req.param('id'));
    const { body } = c.req.valid('json');
    const db = c.get('db');
    const id = crypto.randomUUID();
    await db.batch([
      db.insert(comment).values({ id, postId: p.id, authorId: viewer.id, body }),
      db
        .update(post)
        .set({ commentCount: recountComments(p.id) })
        .where(eq(post.id, p.id)),
    ]);
    const row = await db
      .select({ comment, author: authorCols })
      .from(comment)
      .innerJoin(user, eq(comment.authorId, user.id))
      .where(eq(comment.id, id))
      .get();
    if (!row) throw new HTTPException(500, { message: 'Comment was not saved' });
    return c.json({ comment: shapeComment(row.comment, row.author, viewer.id) }, 201);
  })

  .delete('/comments/:id', async (c) => {
    const viewer = requireUser(c);
    const db = c.get('db');
    const row = await db
      .select({ comment, postAuthorId: post.authorId })
      .from(comment)
      .innerJoin(post, eq(comment.postId, post.id))
      .where(eq(comment.id, c.req.param('id')))
      .get();
    if (!row) throw notFound('Comment');
    const allowed =
      row.comment.authorId === viewer.id || row.postAuthorId === viewer.id || isAdmin(c);
    if (!allowed) throw new HTTPException(403, { message: 'You cannot delete this comment' });
    await db.batch([
      db.delete(comment).where(eq(comment.id, row.comment.id)),
      db
        .update(post)
        .set({ commentCount: recountComments(row.comment.postId) })
        .where(eq(post.id, row.comment.postId)),
    ]);
    return c.body(null, 204);
  });
