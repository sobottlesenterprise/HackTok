import { post, project, type UploadSpec } from '@hacktok/db';
import {
  type CreatedPost,
  IMAGE_TYPES,
  type ImageType,
  LIMITS,
  NewPost,
  VIDEO_TYPES,
  type VideoType,
} from '@hacktok/shared';
import { and, count, eq, gt } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { type AppEnv, type Ctx, notFound, requireUser, signedIn, validate } from '../context';
import { findVisiblePost, origin, shapeRows } from './posts';

const DAY_MS = 86_400_000;

/**
 * Posting is three steps, so a big video never passes through a JSON request:
 *   1. POST /posts               describe the post and its files → pending post + upload URLs
 *   2. PUT  /posts/:id/media/:slot   send each file's bytes
 *   3. POST /posts/:id/publish   checks every file arrived, then puts the post in the feed
 * Pending posts that never get published are deleted by the daily cleanup job.
 */
export const compose = new Hono<AppEnv>()
  .post('/posts', signedIn, validate('json', NewPost), async (c) => {
    const viewer = requireUser(c);
    const input = c.req.valid('json');
    const db = c.get('db');

    const recent = await db
      .select({ n: count() })
      .from(post)
      .where(and(eq(post.authorId, viewer.id), gt(post.createdAt, new Date(Date.now() - DAY_MS))))
      .get();
    if ((recent?.n ?? 0) >= LIMITS.postsPerDay) {
      throw new HTTPException(429, {
        message: `You can post ${LIMITS.postsPerDay} times a day. Try again tomorrow.`,
      });
    }

    // A post can only be attached to one of the poster's own projects.
    let program: string | null = input.program ?? null;
    if (input.projectId) {
      const owned = await db
        .select({ ownerId: project.ownerId, program: project.program })
        .from(project)
        .where(eq(project.id, input.projectId))
        .get();
      if (!owned || owned.ownerId !== viewer.id) throw notFound('Project');
      program ??= owned.program;
    }

    const id = crypto.randomUUID();
    const uploads: Record<string, UploadSpec> = {};
    const add = (slot: string, file: { type: string; size: number }, ext: string) => {
      uploads[slot] = { key: `posts/${id}/${slot}.${ext}`, type: file.type, size: file.size };
      return uploads[slot].key;
    };

    let videoKey: string | null = null;
    let thumbKey: string | null = null;
    let slideKeys: string[] = [];
    if (input.kind === 'video') {
      videoKey = add('video', input.video, VIDEO_TYPES[input.video.type as VideoType]);
      if (input.thumb) thumbKey = add('thumb', input.thumb, IMAGE_TYPES[input.thumb.type]);
    } else {
      slideKeys = input.slides.map((s, i) =>
        add(`slide-${i}`, s, IMAGE_TYPES[s.type as ImageType]),
      );
    }

    await db.insert(post).values({
      id,
      authorId: viewer.id,
      kind: input.kind,
      status: 'pending',
      title: input.title,
      caption: input.caption ?? '',
      program,
      projectId: input.projectId ?? null,
      credit: input.credit ?? null,
      demoUrl: input.demoUrl ?? null,
      repoUrl: input.repoUrl ?? null,
      videoKey,
      thumbKey,
      slideKeys,
      uploads,
    });

    const base = `${origin(c)}/api/posts/${id}/media`;
    const body: CreatedPost = {
      id,
      uploads: Object.entries(uploads).map(([slot, u]) => ({
        slot,
        url: `${base}/${slot}`,
        type: u.type,
        size: u.size,
      })),
    };
    return c.json(body, 201);
  })

  .put('/posts/:id/media/:slot', async (c) => {
    const { spec } = await pendingUpload(c);
    const type = c.req.header('content-type')?.split(';')[0]?.trim();
    if (type !== spec.type) {
      throw new HTTPException(415, { message: `Expected ${spec.type}, got ${type ?? 'nothing'}` });
    }
    const length = Number(c.req.header('content-length'));
    if (length !== spec.size) {
      throw new HTTPException(400, { message: `Expected ${spec.size} bytes, got ${length}` });
    }
    const body = c.req.raw.body;
    if (!body) throw new HTTPException(400, { message: 'No file sent' });

    // R2 needs to know the length up front; FixedLengthStream also rejects a body of any other size.
    const { readable, writable } = new FixedLengthStream(spec.size);
    const [, stored] = await Promise.all([
      body.pipeTo(writable),
      c.env.MEDIA.put(spec.key, readable, {
        httpMetadata: {
          contentType: spec.type,
          cacheControl: 'public, max-age=31536000, immutable',
        },
      }),
    ]).catch(() => {
      throw new HTTPException(400, { message: 'Upload was cut off. Try again.' });
    });
    if (!stored || stored.size !== spec.size) {
      throw new HTTPException(400, { message: 'Upload was cut off. Try again.' });
    }
    return c.body(null, 204);
  })

  .post('/posts/:id/publish', async (c) => {
    const viewer = requireUser(c);
    const row = await findVisiblePost(c, c.req.param('id'));
    if (row.post.authorId !== viewer.id) throw notFound('Post');
    if (row.post.status !== 'pending') {
      throw new HTTPException(409, { message: 'This post is already published' });
    }
    for (const [slot, spec] of Object.entries(row.post.uploads ?? {})) {
      const head = await c.env.MEDIA.head(spec.key);
      if (!head || head.size !== spec.size) {
        throw new HTTPException(409, { message: `${slot} has not finished uploading` });
      }
    }
    const published = await c
      .get('db')
      .update(post)
      .set({ status: 'live', uploads: null, createdAt: new Date() })
      .where(and(eq(post.id, row.post.id), eq(post.status, 'pending')))
      .returning()
      .get();
    if (!published) throw new HTTPException(409, { message: 'This post is already published' });
    const [shaped] = await shapeRows(c, [{ post: published, author: row.author }]);
    return c.json({ post: shaped });
  });

/** The upload slot named in the URL, on a pending post the viewer wrote. */
async function pendingUpload(c: Ctx) {
  const viewer = requireUser(c);
  const id = c.req.param('id') ?? '';
  const row = await c.get('db').select().from(post).where(eq(post.id, id)).get();
  if (!row || row.authorId !== viewer.id) throw notFound('Post');
  if (row.status !== 'pending') {
    throw new HTTPException(409, { message: 'This post is already published' });
  }
  const spec = row.uploads?.[c.req.param('slot') ?? ''];
  if (!spec) throw notFound('Upload slot');
  return { post: row, spec };
}
