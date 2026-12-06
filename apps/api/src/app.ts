import * as schema from '@hacktok/db';
import * as Sentry from '@sentry/cloudflare';
import { drizzle } from 'drizzle-orm/d1';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { createAuth } from './auth';
import type { AppEnv } from './context';
import { compose } from './routes/compose';
import { media } from './routes/media';
import { moderation } from './routes/moderation';
import { posts } from './routes/posts';
import { projects } from './routes/projects';
import { users } from './routes/users';

export const app = new Hono<AppEnv>();

app.use(secureHeaders({ crossOriginResourcePolicy: 'cross-origin' }));

// The web app calls the API with cookies from its own origin (localhost:8081 in dev).
app.use('/api/*', (c, next) =>
  cors({
    origin: c.env.APP_ORIGINS.split(',').map((o) => o.trim()),
    credentials: true,
    allowHeaders: ['Content-Type', 'Authorization'],
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    exposeHeaders: ['set-auth-token'],
    maxAge: 600,
  })(c, next),
);

app.use('*', async (c, next) => {
  const auth = createAuth(c.env);
  c.set('auth', auth);
  c.set('db', drizzle(c.env.DB, { schema }));
  c.set('user', null);
  if (c.req.path.startsWith('/api/') && !c.req.path.startsWith('/api/auth/')) {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    c.set('user', session?.user ?? null);
  }
  await next();
});

// Better Auth: /api/auth/sign-in/social, /api/auth/callback/hackclub, /api/auth/sign-out, ...
app.on(['GET', 'POST'], '/api/auth/*', (c) => c.get('auth').handler(c.req.raw));

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api', users);
app.route('/api', posts);
app.route('/api', compose);
app.route('/api', projects);
app.route('/api', moderation);
app.route('/media', media);

app.notFound((c) => c.json({ error: 'Not found' }, 404));

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(err);
  // Handled here, so Sentry wouldn't see it otherwise. Does nothing when Sentry is off.
  Sentry.captureException(err);
  return c.json({ error: 'Something went wrong' }, 500);
});
