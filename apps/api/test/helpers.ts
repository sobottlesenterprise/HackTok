import { env } from 'cloudflare:workers';
import { app } from '../src/app';

let n = 0;
const uid = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

/** Calls the API in-process with the test bindings. */
export function api(path: string, init: RequestInit & { token?: string; json?: unknown } = {}) {
  const headers = new Headers(init.headers);
  if (init.token) headers.set('authorization', `Bearer ${init.token}`);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(init.json);
  }
  return app.request(`http://localhost${path}`, { ...init, headers, body }, env);
}

/** Creates a user and a session the way a Hack Club sign-in would, and returns its token. */
export async function signedInUser(opts: { username?: string; role?: 'user' | 'admin' } = {}) {
  const id = `user_${uid()}`;
  const username = opts.username ?? `u_${uid()}`.slice(0, 24);
  const token = `token_${uid()}_${crypto.randomUUID()}`;
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO user (id, name, email, username, role, verification_status) VALUES (?, ?, ?, ?, ?, ?)',
    ).bind(id, `Name ${username}`, `${id}@example.com`, username, opts.role ?? 'user', 'verified'),
    env.DB.prepare('INSERT INTO session (id, token, user_id, expires_at) VALUES (?, ?, ?, ?)').bind(
      `sess_${uid()}`,
      token,
      id,
      Date.now() + 86_400_000,
    ),
  ]);
  return { id, username, token };
}

/** Inserts a post directly, skipping the upload steps (compose.test.ts covers those). */
export async function createPost(
  authorId: string,
  opts: {
    title?: string;
    status?: 'pending' | 'live' | 'hidden';
    program?: string;
    ageHours?: number;
    likes?: number;
    slides?: string[];
  } = {},
) {
  const id = `post_${uid()}`;
  const createdAt = Date.now() - (opts.ageHours ?? 0) * 3_600_000;
  await env.DB.prepare(
    `INSERT INTO post (id, author_id, kind, status, title, program, slide_keys, like_count, created_at, updated_at)
     VALUES (?, ?, 'slideshow', ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      authorId,
      opts.status ?? 'live',
      opts.title ?? `Post ${id}`,
      opts.program ?? null,
      JSON.stringify(opts.slides ?? [`test/${id}.webp`]),
      opts.likes ?? 0,
      createdAt,
      createdAt,
    )
    .run();
  return id;
}

export async function json<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}
