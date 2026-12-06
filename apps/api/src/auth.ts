import { expo } from '@better-auth/expo';
import * as schema from '@hacktok/db';
import { USERNAME_PATTERN } from '@hacktok/shared';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { bearer } from 'better-auth/plugins/bearer';
import { genericOAuth } from 'better-auth/plugins/generic-oauth';
import { eq } from 'drizzle-orm';
import { type DrizzleD1Database, drizzle } from 'drizzle-orm/d1';
import type { Env } from './env';

export const HACKCLUB_PROVIDER_ID = 'hackclub';

const HACKCLUB = {
  authorizationUrl: 'https://auth.hackclub.com/oauth/authorize',
  tokenUrl: 'https://auth.hackclub.com/oauth/token',
  userInfoUrl: 'https://auth.hackclub.com/oauth/userinfo',
  // Community apps may request these (https://auth.hackclub.com/docs/oidc-guide).
  scopes: ['openid', 'profile', 'email', 'slack_id', 'verification_status'],
};

/** Claims Hack Club Auth returns for the scopes above. */
export type HackClubProfile = {
  sub: string;
  name?: string;
  nickname?: string;
  given_name?: string;
  email?: string;
  email_verified?: boolean;
  slack_id?: string;
  verification_status?: string;
};

/** Maps Hack Club's claims onto our user columns. Runs on every sign-in. */
export function mapHackClubProfile(p: HackClubProfile) {
  return {
    name: (p.name || p.nickname || p.given_name || 'Hack Clubber').slice(0, 50),
    email: p.email,
    emailVerified: p.email_verified ?? false,
    slackId: p.slack_id ?? null,
    verificationStatus: p.verification_status ?? null,
  };
}

/** A lowercase handle from a display name, e.g. "Heidi T." -> "heidi_t". */
export function usernameBase(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // drop accents: "Zoë" -> "Zoe"
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  return base.length >= 3 ? base : `hacker${base}`;
}

async function uniqueUsername(db: DrizzleD1Database<typeof schema>, name: string) {
  const base = usernameBase(name);
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? base : `${base}_${Math.floor(Math.random() * 10_000)}`;
    if (!USERNAME_PATTERN.test(candidate)) continue;
    const taken = await db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.username, candidate))
      .get();
    if (!taken) return candidate;
  }
  return `hacker_${crypto.randomUUID().slice(0, 8)}`;
}

export function createAuth(env: Env) {
  const db = drizzle(env.DB, { schema });
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: 'sqlite', schema }),
    // Hack Club Auth is the only way in: no passwords stored here.
    emailAndPassword: { enabled: false },
    // Endpoints HackTok doesn't use. /update-user would let users edit Hack Club-owned fields.
    disabledPaths: ['/update-user', '/change-email', '/delete-user'],
    trustedOrigins: [
      ...env.APP_ORIGINS.split(',').map((o) => o.trim()),
      'hacktok://',
      // Expo Go during development
      'exp://',
    ],
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh the expiry once a day
    },
    user: {
      additionalFields: {
        username: { type: 'string', required: false, input: false },
        bio: { type: 'string', required: false, input: false, defaultValue: '' },
        // `input: true` so Hack Club's values are saved at sign-in. Users still can't set them:
        // Better Auth's /update-user endpoint is disabled below; profile edits go through PATCH /api/me.
        slackId: { type: 'string', required: false, input: true },
        verificationStatus: { type: 'string', required: false, input: true },
        role: { type: 'string', required: false, input: false, defaultValue: 'user' },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({
            data: { ...user, username: await uniqueUsername(db, user.name) },
          }),
        },
      },
    },
    plugins: [
      genericOAuth({
        config: [
          {
            providerId: HACKCLUB_PROVIDER_ID,
            name: 'Hack Club',
            clientId: env.HACKCLUB_CLIENT_ID,
            clientSecret: env.HACKCLUB_CLIENT_SECRET,
            authorizationUrl: HACKCLUB.authorizationUrl,
            tokenUrl: HACKCLUB.tokenUrl,
            userInfoUrl: HACKCLUB.userInfoUrl,
            scopes: HACKCLUB.scopes,
            pkce: true,
            // Hack Club's stable user id is the OIDC `sub` claim ("ident!..."), not `id`.
            accountSubject: ({ profile }) => String((profile as { sub?: unknown }).sub ?? ''),
            // Keep name, email, Slack ID and verification in step with Hack Club on each sign-in.
            overrideUserInfo: true,
            mapProfileToUser: (profile) =>
              mapHackClubProfile(profile as unknown as HackClubProfile),
          },
        ],
      }),
      // Lets the native app and tests send `Authorization: Bearer <session token>`.
      bearer(),
      // Cookie handling and deep-link redirects for the Expo app.
      expo(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type SessionUser = Auth['$Infer']['Session']['user'];
