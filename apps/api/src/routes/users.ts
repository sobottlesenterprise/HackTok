import { follow, post, user } from '@hacktok/db';
import { PROGRAMS, type Profile, UpdateProfile, USERNAME_PATTERN } from '@hacktok/shared';
import { and, count, eq, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { type AppEnv, type Ctx, notFound, requireUser, validate } from '../context';
import { me, publicUser, slackUrl } from '../serialize';

async function findUser(c: Ctx) {
  const username = (c.req.param('username') ?? '').toLowerCase();
  if (!USERNAME_PATTERN.test(username)) throw notFound('User');
  const row = await c.get('db').select().from(user).where(eq(user.username, username)).get();
  if (!row) throw notFound('User');
  return row;
}

async function followerCount(c: Ctx, userId: string) {
  const r = await c
    .get('db')
    .select({ n: count() })
    .from(follow)
    .where(eq(follow.followingId, userId))
    .get();
  return r?.n ?? 0;
}

export const users = new Hono<AppEnv>()
  .get('/me', async (c) => {
    const viewer = requireUser(c);
    const row = await c.get('db').select().from(user).where(eq(user.id, viewer.id)).get();
    if (!row) throw new HTTPException(401, { message: 'Sign in first' });
    return c.json({ user: me(row) });
  })

  .patch('/me', validate('json', UpdateProfile), async (c) => {
    const viewer = requireUser(c);
    const changes = c.req.valid('json');
    const db = c.get('db');
    if (changes.username) {
      const taken = await db
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.username, changes.username), ne(user.id, viewer.id)))
        .get();
      if (taken) throw new HTTPException(409, { message: 'That username is taken' });
    }
    const row = await db.update(user).set(changes).where(eq(user.id, viewer.id)).returning().get();
    if (!row) throw new HTTPException(401, { message: 'Sign in first' });
    return c.json({ user: me(row) });
  })

  .get('/users/:username', async (c) => {
    const row = await findUser(c);
    const db = c.get('db');
    const viewerId = c.get('user')?.id ?? null;
    const [posts, followers, following, mine] = await Promise.all([
      db
        .select({ n: count() })
        .from(post)
        .where(and(eq(post.authorId, row.id), eq(post.status, 'live')))
        .get(),
      followerCount(c, row.id),
      db.select({ n: count() }).from(follow).where(eq(follow.followerId, row.id)).get(),
      viewerId
        ? db
            .select({ id: follow.followerId })
            .from(follow)
            .where(and(eq(follow.followerId, viewerId), eq(follow.followingId, row.id)))
            .get()
        : undefined,
    ]);
    const body: Profile = {
      user: publicUser(row),
      postCount: posts?.n ?? 0,
      followerCount: followers,
      followingCount: following?.n ?? 0,
      followedByMe: Boolean(mine),
      isMe: viewerId === row.id,
      links: row.links ?? [],
      slackUrl: row.slackId && !row.hideSlack ? slackUrl(row.slackId) : null,
    };
    return c.json(body);
  })

  // ---------- follows ----------
  .post('/users/:username/follow', async (c) => {
    const viewer = requireUser(c);
    const row = await findUser(c);
    if (row.id === viewer.id)
      throw new HTTPException(400, { message: "You can't follow yourself" });
    await c
      .get('db')
      .insert(follow)
      .values({ followerId: viewer.id, followingId: row.id })
      .onConflictDoNothing();
    return c.json({ followedByMe: true, followerCount: await followerCount(c, row.id) });
  })

  .delete('/users/:username/follow', async (c) => {
    const viewer = requireUser(c);
    const row = await findUser(c);
    await c
      .get('db')
      .delete(follow)
      .where(and(eq(follow.followerId, viewer.id), eq(follow.followingId, row.id)));
    return c.json({ followedByMe: false, followerCount: await followerCount(c, row.id) });
  })

  .get('/programs', async (c) => {
    const counts = await c
      .get('db')
      .select({ program: post.program, posts: count() })
      .from(post)
      .where(eq(post.status, 'live'))
      .groupBy(post.program);
    const bySlug = new Map(counts.map((r) => [r.program, r.posts]));
    const programs = PROGRAMS.map((p) => ({ ...p, postCount: bySlug.get(p.slug) ?? 0 })).sort(
      (a, b) =>
        Number(a.slug === 'other') - Number(b.slug === 'other') ||
        b.postCount - a.postCount ||
        a.name.localeCompare(b.name),
    );
    return c.json({ programs });
  });
