// "Sign in with Slack" (OpenID Connect) for linking a Hack Club Slack account.
// Docs: https://api.slack.com/authentication/sign-in-with-slack
import crypto from 'node:crypto';

export const HACK_CLUB_TEAM_ID = 'T0266FRGM';

export function slackConfig(env = process.env) {
  const clientId = env.SLACK_CLIENT_ID;
  const clientSecret = env.SLACK_CLIENT_SECRET;
  const baseUrl = (env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
  return {
    enabled: Boolean(clientId && clientSecret),
    clientId,
    clientSecret,
    redirectUri: `${baseUrl}/auth/slack/callback`,
    // Set SLACK_TEAM_ID="" to allow any workspace.
    teamId: env.SLACK_TEAM_ID ?? HACK_CLUB_TEAM_ID,
  };
}

export function authorizeUrl(cfg, state) {
  const u = new URL('https://slack.com/openid/connect/authorize');
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'openid profile');
  u.searchParams.set('client_id', cfg.clientId);
  u.searchParams.set('state', state);
  u.searchParams.set('redirect_uri', cfg.redirectUri);
  if (cfg.teamId) u.searchParams.set('team', cfg.teamId);
  return u.toString();
}

export function newState() {
  return crypto.randomBytes(16).toString('base64url');
}

/** Exchange an auth code for the Slack user's identity. */
export async function fetchSlackIdentity(cfg, code, fetchImpl = fetch) {
  const tokenRes = await fetchImpl('https://slack.com/api/openid.connect.token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code,
      redirect_uri: cfg.redirectUri,
    }),
  });
  const token = await tokenRes.json();
  if (!token.ok) throw new Error(`Slack token exchange failed: ${token.error}`);

  const infoRes = await fetchImpl('https://slack.com/api/openid.connect.userInfo', {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });
  const info = await infoRes.json();
  if (!info.ok) throw new Error(`Slack userInfo failed: ${info.error}`);

  return {
    slackId: info['https://slack.com/user_id'] || info.sub,
    teamId: info['https://slack.com/team_id'],
    name: info.name || info.given_name || 'hacker',
    avatar: info.picture || null,
  };
}
