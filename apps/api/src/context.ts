import type * as schema from '@hacktok/db';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import { validator } from 'hono/validator';
import type { z } from 'zod';
import type { Auth, SessionUser } from './auth';
import type { Env } from './env';

export type AppEnv = {
  Bindings: Env;
  Variables: {
    auth: Auth;
    db: DrizzleD1Database<typeof schema>;
    user: SessionUser | null;
  };
};

export type Ctx = Context<AppEnv>;

export function requireUser(c: Ctx): SessionUser {
  const user = c.get('user');
  if (!user) throw new HTTPException(401, { message: 'Sign in first' });
  return user;
}

/** Route middleware: 401 before anything else (such as body validation) runs. */
export const signedIn = createMiddleware<AppEnv>(async (c, next) => {
  requireUser(c);
  await next();
});

export const notFound = (what: string) => new HTTPException(404, { message: `${what} not found` });

/** Validates a request part with a Zod schema; failures become `400 { error }`. */
export function validate<T extends z.ZodType, Target extends 'json' | 'query' | 'param'>(
  target: Target,
  schema: T,
) {
  return validator(target, (value) => {
    const result = schema.safeParse(value);
    if (!result.success) {
      const issue = result.error.issues[0];
      const field = issue?.path.join('.');
      const message = issue ? (field ? `${field}: ${issue.message}` : issue.message) : 'Invalid';
      throw new HTTPException(400, { message });
    }
    return result.data as z.output<T>;
  });
}
