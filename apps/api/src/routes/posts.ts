import { comment, follow, like, type PostRow, post, project, save, user } from '@hacktok/db';
import { type FeedPage, FeedQuery, LIMITS, NewComment, type Post } from '@hacktok/shared';
import { and, asc, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { type AppEnv, type Ctx, notFound, requireUser, signedIn, validate } from '../context';
import { decodeNewCursor, decodeOffset, encodeNewCursor, HOT_CANDIDATES } from '../feed';
import { publicUser, shapeComment, shapePost } from '../serialize';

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

type AuthorRow = Parameters<typeof shapePost>[1];

/**
 * Shapes posts for the viewer: whether they liked or saved each one, whether they follow
 * its author, and the title of the project it belongs to. A few small queries per page.
 */
export async function shapeRows(
  c: Ctx,
  rows: { post: PostRow; author: AuthorRow }[],
): Promise<Post[]> {
  if (rows.length === 0) return [];
  const db = c.get('db');
  const viewerId = c.get('user')?.id ?? null;
  const postIds = rows.map((r) => r.post.id);
  const authorIds = [...new Set(rows.map((r) => r.post.authorId))];
  const projectIds = [
    ...new Set(rows.map((r) => r.post.projectId).filter((id): id is string => Boolean(id))),
  ];
  const [liked, saved, followed, projects] = await Promise.all([
    viewerId
      ? db
          .select({ id: like.postId })
          .from(like)
          .where(and(eq(like.userId, viewerId), inArray(like.postId, postIds)))
      : [],
    viewerId
      ? db
          .select({ id: save.postId })
          .from(save)
          .where(and(eq(save.userId, viewerId), inArray(save.postId, postIds)))
      : [],
    viewerId
      ? db
          .select({ id: follow.followingId })
          .from(follow)
          .where(and(eq(follow.followerId, viewerId), inArray(follow.followingId, authorIds)))
      : [],
    projectIds.length
      ? db
          .select({ id: project.id, title: project.title })
          .from(project)
          .where(inArray(project.id, projectIds))
      : [],
  ]);
  const likedIds = new Set(liked.map((r) => r.id));
  const savedIds = new Set(saved.map((r) => r.id));
  const followedIds = new Set(followed.map((r) => r.id));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  return rows.map((r) =>
    shapePost(r.post, r.author, {
      origin: origin(c),
      viewerId,
      likedByMe: likedIds.has(r.post.id),
      savedByMe: savedIds.has(r.post.id),
      followingAuthor: followedIds.has(r.post.authorId),
      project: (r.post.projectId && projectById.get(r.post.projectId)) || null,
    }),
  );
}

const recountLikes = (postId: string) =>
  sql`(select count(*) from "like" where "like"."post_id" = ${postId})`;
const recountComments = (postId: string) =>
  sql`(select count(*) from "comment" where "comment"."post_id" = ${postId})`;

export const posts = new Hono<AppEnv>()
  // ---------- feed ----------
  .get('/posts', validate('query', FeedQuery), async (c) => {
    const q = c.req.valid('query');
    requireUser(c);
    const db = c.get('db');
    const where = [eq(post.status, 'live')];
    if (q.program) where.push(eq(post.program, q.program));
    if (q.user) where.push(eq(user.username, q.user));
    if (q.project) where.push(eq(post.projectId, q.project));
    if (q.sort === 'following') {
      const viewer = requireUser(c);
      where.push(
        inArray(
          post.authorId,
          db
            .select({ id: follow.followingId })
            .from(follow)
            .where(eq(follow.followerId, viewer.id)),
        ),
      );
    }

    const base = () =>
      db
        .select({ post, author: authorCols })
        .from(post)
        .innerJoin(user, eq(post.authorId, user.id));

    let rows: Awaited<ReturnType<ReturnType<typeof base>['all']>>;
    let nextCursor: string | null = null;

    if (q.sort === 'saved') {
      // Newest saves first; an offset cursor is fine for one person's bookmarks.
      const viewer = requireUser(c);
      const offset = decodeOffset(q.cursor);
      rows = await base()
        .innerJoin(save, and(eq(save.postId, post.id), eq(save.userId, viewer.id)))
        .where(and(...where))
        .orderBy(desc(save.createdAt), desc(post.id))
        .limit(LIMITS.pageSize + 1)
        .offset(offset)
        .all();
      if (rows.length > LIMITS.pageSize) {
        rows = rows.slice(0, LIMITS.pageSize);
        nextCursor = String(offset + LIMITS.pageSize);
      }
    } else if (q.sort === 'new' || q.sort === 'following') {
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
      candidates.sort(
        (a, b) =>
          shuffleRank(a.post.id, q.seed ?? 0) - shuffleRank(b.post.id, q.seed ?? 0) ||
          a.post.id.localeCompare(b.post.id),
      );
      rows = candidates.slice(offset, offset + LIMITS.pageSize);
      if (offset + LIMITS.pageSize < candidates.length)
        nextCursor = String(offset + LIMITS.pageSize);
    }

    const body: FeedPage = { posts: await shapeRows(c, rows), nextCursor };
    return c.json(body);
  })

  // ---------- one post ----------
  .get('/posts/:id', async (c) => {
    const row = await findVisiblePost(c, c.req.param('id'));
    const [shaped] = await shapeRows(c, [row]);
    return c.json({ post: shaped });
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

  .get('/posts/:id/likes', async (c) => {
    const { post: p } = await findVisiblePost(c, c.req.param('id'));
    const rows = await c
      .get('db')
      .select({ author: authorCols })
      .from(like)
      .innerJoin(user, eq(like.userId, user.id))
      .where(eq(like.postId, p.id))
      .orderBy(desc(like.createdAt), desc(user.id))
      .limit(500);
    return c.json({ users: rows.map((r) => publicUser(r.author)), total: p.likeCount });
  })

  // ---------- saves (private bookmarks) ----------
  .post('/posts/:id/save', async (c) => {
    const viewer = requireUser(c);
    const { post: p } = await findVisiblePost(c, c.req.param('id'));
    await c
      .get('db')
      .insert(save)
      .values({ userId: viewer.id, postId: p.id })
      .onConflictDoNothing();
    return c.json({ savedByMe: true });
  })

  .delete('/posts/:id/save', async (c) => {
    const viewer = requireUser(c);
    await c
      .get('db')
      .delete(save)
      .where(and(eq(save.userId, viewer.id), eq(save.postId, c.req.param('id'))));
    return c.json({ savedByMe: false });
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
    const comments = rows.map((r) => shapeComment(r.comment, r.author, viewerId));
    const byId = new Map(comments.map((entry) => [entry.id, entry]));
    const roots = [];
    for (const entry of comments) {
      const parent = entry.parentId ? byId.get(entry.parentId) : undefined;
      if (parent) parent.replies.push(entry);
      else roots.push(entry);
    }
    return c.json({ comments: roots });
  })

  .post('/posts/:id/comments', signedIn, validate('json', NewComment), async (c) => {
    const viewer = requireUser(c);
    const { post: p } = await findVisiblePost(c, c.req.param('id'));
    const { body, parentId } = c.req.valid('json');
    const db = c.get('db');
    if (parentId) {
      const parent = await db
        .select({ parentId: comment.parentId })
        .from(comment)
        .where(and(eq(comment.id, parentId), eq(comment.postId, p.id)))
        .get();
      if (!parent || parent.parentId) {
        throw new HTTPException(400, {
          message: 'Replies must be attached to a top-level comment',
        });
      }
    }
    const id = crypto.randomUUID();
    await db.batch([
      db.insert(comment).values({ id, postId: p.id, authorId: viewer.id, body, parentId }),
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

/** A deterministic per-session rank so paginated pages share one shuffled order. */
function shuffleRank(id: string, seed: number) {
  let hash = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 16777619) >>> 0;
  }
  return hash;
}
