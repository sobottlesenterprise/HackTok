import { describe, expect, it } from 'vitest';
import { mapHackClubProfile, usernameBase } from '../src/auth';
import { api, json, signedInUser } from './helpers';

describe('Sign in with Hack Club', () => {
  it('sends the user to Hack Club Auth with the community-app scopes and PKCE', async () => {
    const res = await api('/api/auth/sign-in/social', {
      method: 'POST',
      headers: { origin: 'http://localhost:8081' },
      json: { provider: 'hackclub', callbackURL: 'http://localhost:8081/' },
    });
    expect(res.status).toBe(200);
    const { url } = await json<{ url: string }>(res);
    const u = new URL(url);
    expect(`${u.origin}${u.pathname}`).toBe('https://auth.hackclub.com/oauth/authorize');
    expect(u.searchParams.get('client_id')).toBe('test-client-id');
    expect(u.searchParams.get('redirect_uri')).toBe(
      'http://localhost:8787/api/auth/callback/hackclub',
    );
    expect(u.searchParams.get('scope')?.split(' ').sort()).toEqual(
      ['email', 'openid', 'profile', 'slack_id', 'verification_status'].sort(),
    );
    expect(u.searchParams.get('code_challenge_method')).toBe('S256');
    expect(u.searchParams.get('state')).toBeTruthy();
  });

  it('maps Hack Club claims onto a HackTok user', () => {
    expect(
      mapHackClubProfile({
        sub: 'ident!abc',
        name: 'Heidi Trashworth',
        email: 'heidi@example.com',
        email_verified: true,
        slack_id: 'U123',
        verification_status: 'verified',
      }),
    ).toEqual({
      name: 'Heidi Trashworth',
      email: 'heidi@example.com',
      emailVerified: true,
      slackId: 'U123',
      verificationStatus: 'verified',
    });
    expect(mapHackClubProfile({ sub: 'ident!x' }).name).toBe('Hack Clubber');
  });

  it('turns display names into valid usernames', () => {
    expect(usernameBase('Heidi T.')).toBe('heidi_t');
    expect(usernameBase('Zoë Ünïcode')).toBe('zoe_unicode');
    expect(usernameBase('A')).toBe('hackera');
    expect(usernameBase('!!!')).toBe('hacker');
  });

  it('has no password sign-up', async () => {
    const res = await api('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { origin: 'http://localhost:8081' },
      json: { email: 'a@example.com', password: 'password123', name: 'A' },
    });
    expect(res.ok).toBe(false);
  });
});

describe('Hack Club-owned fields', () => {
  it("can't be changed by the user through Better Auth's update endpoint", async () => {
    const me = await signedInUser();
    const res = await api('/api/auth/update-user', {
      method: 'POST',
      token: me.token,
      headers: { origin: 'http://localhost:8081' },
      json: { verificationStatus: 'verified', slackId: 'UFAKE' },
    });
    expect(res.ok).toBe(false);
    // and PATCH /api/me ignores them
    const patched = await api('/api/me', {
      method: 'PATCH',
      token: me.token,
      json: { slackId: 'UFAKE', bio: 'hi' },
    });
    const { user } = await json<{ user: { slackId: string | null } }>(patched);
    expect(user.slackId).toBeNull();
  });
});

describe('/api/me', () => {
  it('needs a session', async () => {
    const res = await api('/api/me');
    expect(res.status).toBe(401);
    expect(await json(res)).toEqual({ error: 'Sign in first' });
  });

  it('returns and updates the signed-in user', async () => {
    const me = await signedInUser();
    const res = await api('/api/me', { token: me.token });
    expect(res.status).toBe(200);
    const { user } = await json<{ user: { username: string; verified: boolean } }>(res);
    expect(user.username).toBe(me.username);
    expect(user.verified).toBe(true);

    const newName = `renamed_${me.id.slice(-6)}`.toLowerCase();
    const patched = await api('/api/me', {
      method: 'PATCH',
      token: me.token,
      json: { username: newName.toUpperCase(), bio: '  I make keyboards  ' },
    });
    expect(patched.status).toBe(200);
    const body = await json<{ user: { username: string; bio: string } }>(patched);
    expect(body.user.username).toBe(newName);
    expect(body.user.bio).toBe('I make keyboards');
  });

  it('refuses a taken or invalid username', async () => {
    const a = await signedInUser();
    const b = await signedInUser();
    const taken = await api('/api/me', {
      method: 'PATCH',
      token: b.token,
      json: { username: a.username },
    });
    expect(taken.status).toBe(409);
    const invalid = await api('/api/me', {
      method: 'PATCH',
      token: b.token,
      json: { username: 'x!' },
    });
    expect(invalid.status).toBe(400);
  });
});
