import type { Me } from '@hacktok/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, json } from './helpers';

/** Collects Set-Cookie headers into a Cookie header, like a browser would. */
function cookieJar() {
  const jar = new Map<string, string>();
  return {
    take(res: Response) {
      for (const c of res.headers.getSetCookie()) {
        const [pair] = c.split(';');
        const i = pair!.indexOf('=');
        jar.set(pair!.slice(0, i), pair!.slice(i + 1));
      }
    },
    header: () => [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
  };
}

/** Pretends to be auth.hackclub.com's token and userinfo endpoints. */
function fakeHackClub(profile: Record<string, unknown>) {
  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.origin !== 'https://auth.hackclub.com') return realFetch(input, init);
    calls.push(url.pathname);
    if (url.pathname === '/oauth/token') {
      return Response.json({ access_token: 'idntk.test', token_type: 'Bearer', expires_in: 3600 });
    }
    if (url.pathname === '/oauth/userinfo') return Response.json(profile);
    return new Response('not found', { status: 404 });
  });
  return calls;
}

async function signInWithHackClub(profile: Record<string, unknown>) {
  const jar = cookieJar();
  const start = await api('/api/auth/sign-in/social', {
    method: 'POST',
    headers: { origin: 'http://localhost:8081' },
    json: { provider: 'hackclub', callbackURL: 'http://localhost:8081/' },
  });
  jar.take(start);
  const { url } = await json<{ url: string }>(start);
  const state = new URL(url).searchParams.get('state');

  const calls = fakeHackClub(profile);
  const callback = await api(`/api/auth/callback/hackclub?code=test-code&state=${state}`, {
    headers: { cookie: jar.header() },
    redirect: 'manual',
  });
  jar.take(callback);
  return { callback, jar, calls };
}

afterEach(() => vi.restoreAllMocks());

describe('full Hack Club sign-in', () => {
  it('creates an account from the Hack Club profile and signs the user in', async () => {
    const { callback, jar, calls } = await signInWithHackClub({
      sub: 'ident!flow1',
      name: 'Orpheus Dino',
      email: 'orpheus-flow@example.com',
      email_verified: true,
      slack_id: 'U0FLOW1',
      verification_status: 'verified',
    });
    expect(calls).toEqual(['/oauth/token', '/oauth/userinfo']);
    expect(callback.status).toBe(302);
    expect(callback.headers.get('location')).toBe('http://localhost:8081/');

    const res = await api('/api/me', { headers: { cookie: jar.header() } });
    expect(res.status).toBe(200);
    const { user } = await json<{ user: Me }>(res);
    expect(user).toMatchObject({
      name: 'Orpheus Dino',
      email: 'orpheus-flow@example.com',
      slackId: 'U0FLOW1',
      verified: true,
    });
    expect(user.username).toMatch(/^orpheus_dino(_\d+)?$/);
  });

  it('signs the same Hack Clubber into the same account next time, with fresh details', async () => {
    const profile = {
      sub: 'ident!flow2',
      name: 'Heidi',
      email: 'heidi-flow@example.com',
      email_verified: true,
      verification_status: 'pending',
    };
    const first = await signInWithHackClub(profile);
    const a = await json<{ user: Me }>(
      await api('/api/me', { headers: { cookie: first.jar.header() } }),
    );
    expect(a.user.verified).toBe(false);
    vi.restoreAllMocks();

    const second = await signInWithHackClub({ ...profile, verification_status: 'verified' });
    const b = await json<{ user: Me }>(
      await api('/api/me', { headers: { cookie: second.jar.header() } }),
    );
    expect(b.user.id).toBe(a.user.id);
    expect(b.user.username).toBe(a.user.username);
    expect(b.user.verified).toBe(true);
  });
});
