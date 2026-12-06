import { post, project, user } from '@hacktok/db';
import { type HackatimeProjects, ProjectDetails, USERNAME_PATTERN } from '@hacktok/shared';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { type AppEnv, type Ctx, notFound, requireUser, signedIn, validate } from '../context';
import { HACKATIME_TTL_MS, projectNames, projectSeconds } from '../hackatime';
import { shapeProject } from '../serialize';
import { authorCols } from './posts';

const ownerCols = { ...authorCols, slackId: user.slackId };

async function findProject(c: Ctx, id: string) {
  const row = await c
    .get('db')
    .select({ project, owner: ownerCols })
    .from(project)
    .innerJoin(user, eq(project.ownerId, user.id))
    .where(eq(project.id, id))
    .get();
  if (!row) throw notFound('Project');
  return row;
}

async function ownProject(c: Ctx, id: string) {
  const viewer = requireUser(c);
  const row = await findProject(c, id);
  if (row.project.ownerId !== viewer.id) throw notFound('Project');
  return row;
}

/** Live posts per project. */
async function postCounts(c: Ctx, ids: string[]) {
  if (ids.length === 0) return new Map<string, number>();
  const rows = await c
    .get('db')
    .select({ id: post.projectId, n: count() })
    .from(post)
    .where(and(inArray(post.projectId, ids), eq(post.status, 'live')))
    .groupBy(post.projectId);
  return new Map(rows.map((r) => [r.id as string, r.n]));
}

/** Fetches hours from Hackatime when the cached value is missing or old. */
async function refreshHackatime(
  c: Ctx,
  p: typeof project.$inferSelect,
  slackId: string | null,
  force = false,
) {
  if (!p.hackatimeProject) return p;
  const fresh =
    p.hackatimeCheckedAt && Date.now() - p.hackatimeCheckedAt.getTime() < HACKATIME_TTL_MS;
  if (fresh && !force) return p;
  const result = slackId
    ? await projectSeconds(slackId, p.hackatimeProject)
    : { status: 'missing' as const, seconds: null };
  // Keep the last known hours if Hackatime is just down.
  const seconds = result.status === 'error' ? p.hackatimeSeconds : result.seconds;
  const updated = await c
    .get('db')
    .update(project)
    .set({
      hackatimeSeconds: seconds,
      hackatimeStatus: result.status,
      hackatimeCheckedAt: new Date(),
    })
    .where(eq(project.id, p.id))
    .returning()
    .get();
  return updated ?? p;
}

const columns = (d: ProjectDetails) => ({
  title: d.title,
  description: d.description ?? '',
  program: d.program ?? null,
  demoUrl: d.demoUrl ?? null,
  repoUrl: d.repoUrl ?? null,
  hackatimeProject: d.hackatimeProject ?? null,
});

export const projects = new Hono<AppEnv>()
  .post('/projects', signedIn, validate('json', ProjectDetails), async (c) => {
    const viewer = requireUser(c);
    const id = crypto.randomUUID();
    await c
      .get('db')
      .insert(project)
      .values({ id, ownerId: viewer.id, ...columns(c.req.valid('json')) });
    const row = await findProject(c, id);
    const p = await refreshHackatime(c, row.project, row.owner.slackId, true);
    return c.json(
      { project: shapeProject(p, row.owner, { viewerId: viewer.id, postCount: 0 }) },
      201,
    );
  })

  .get('/projects/:id', async (c) => {
    const row = await findProject(c, c.req.param('id'));
    const p = await refreshHackatime(c, row.project, row.owner.slackId);
    const counts = await postCounts(c, [p.id]);
    return c.json({
      project: shapeProject(p, row.owner, {
        viewerId: c.get('user')?.id ?? null,
        postCount: counts.get(p.id) ?? 0,
      }),
    });
  })

  .patch('/projects/:id', validate('json', ProjectDetails), async (c) => {
    const row = await ownProject(c, c.req.param('id'));
    const changes = columns(c.req.valid('json'));
    const relink = changes.hackatimeProject !== row.project.hackatimeProject;
    const updated = await c
      .get('db')
      .update(project)
      .set({
        ...changes,
        ...(relink
          ? { hackatimeSeconds: null, hackatimeStatus: null, hackatimeCheckedAt: null }
          : {}),
      })
      .where(eq(project.id, row.project.id))
      .returning()
      .get();
    if (!updated) throw notFound('Project');
    const p = await refreshHackatime(c, updated, row.owner.slackId, relink);
    const counts = await postCounts(c, [p.id]);
    return c.json({
      project: shapeProject(p, row.owner, {
        viewerId: row.project.ownerId,
        postCount: counts.get(p.id) ?? 0,
      }),
    });
  })

  /** Deletes the project; its posts stay, unattached. */
  .delete('/projects/:id', async (c) => {
    const row = await ownProject(c, c.req.param('id'));
    const db = c.get('db');
    // Detach posts first: databases migrated before 0002 was fixed lack ON DELETE SET NULL.
    await db.batch([
      db.update(post).set({ projectId: null }).where(eq(post.projectId, row.project.id)),
      db.delete(project).where(eq(project.id, row.project.id)),
    ]);
    return c.body(null, 204);
  })

  .get('/users/:username/projects', async (c) => {
    const username = c.req.param('username').toLowerCase();
    if (!USERNAME_PATTERN.test(username)) throw notFound('User');
    const db = c.get('db');
    const rows = await db
      .select({ project, owner: ownerCols })
      .from(project)
      .innerJoin(user, eq(project.ownerId, user.id))
      .where(eq(user.username, username))
      .orderBy(desc(project.updatedAt))
      .limit(50);
    const counts = await postCounts(
      c,
      rows.map((r) => r.project.id),
    );
    const viewerId = c.get('user')?.id ?? null;
    return c.json({
      projects: rows.map((r) =>
        shapeProject(r.project, r.owner, { viewerId, postCount: counts.get(r.project.id) ?? 0 }),
      ),
    });
  })

  /** My Hackatime project names, for linking one to a project. */
  .get('/me/hackatime/projects', async (c) => {
    const viewer = requireUser(c);
    const row = await c
      .get('db')
      .select({ slackId: user.slackId })
      .from(user)
      .where(eq(user.id, viewer.id))
      .get();
    if (!row?.slackId) {
      const body: HackatimeProjects = { status: 'unlinked', projects: [] };
      return c.json(body);
    }
    const body: HackatimeProjects = await projectNames(row.slackId);
    if (body.status === 'error') {
      throw new HTTPException(502, { message: 'Hackatime did not answer. Try again.' });
    }
    return c.json(body);
  });
