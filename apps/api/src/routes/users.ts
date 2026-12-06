import { post, user } from '@hacktok/db';
import { PROGRAMS, UpdateProfile, USERNAME_PATTERN } from '@hacktok/shared';
import { and, count, eq, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { type AppEnv, notFound, requireUser, validate } from '../context';
import { me, publicUser } from '../serialize';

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
    const username = c.req.param('username').toLowerCase();
    if (!USERNAME_PATTERN.test(username)) throw notFound('User');
    const db = c.get('db');
    const row = await db.select().from(user).where(eq(user.username, username)).get();
    if (!row) throw notFound('User');
    const stats = await db
      .select({ posts: count() })
      .from(post)
      .where(and(eq(post.authorId, row.id), eq(post.status, 'live')))
      .get();
    return c.json({ user: publicUser(row), postCount: stats?.posts ?? 0 });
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
