import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

let server, base, tmp;

// Fake Slack API used by the OAuth callback.
const fakeSlack = async (url) => {
  if (url.includes('openid.connect.token')) return Response.json({ ok: true, access_token: 'xoxp-fake' });
  return Response.json({
    ok: true,
    sub: 'U123',
    'https://slack.com/user_id': 'U123',
    'https://slack.com/team_id': 'T0266FRGM',
    name: 'Slacky McSlack',
    picture: 'https://example.com/a.png',
  });
};

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hacktok-'));
  const app = createApp({
    db: openDb(':memory:'),
    uploadsDir: path.join(tmp, 'uploads'),
    slack: { enabled: true, clientId: 'id', clientSecret: 's', redirectUri: 'http://x/cb', teamId: 'T0266FRGM' },
    fetchImpl: fakeSlack,
  });
  await new Promise((r) => (server = app.listen(0, r)));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A tiny cookie-keeping client. */
function client() {
  let cookie = '';
  const call = async (method, p, body, { raw = false } = {}) => {
    const init = { method, headers: { cookie }, redirect: 'manual' };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined) {
      init.headers['content-type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const res = await fetch(base + p, init);
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(';');
      const [k, v] = kv.split('=');
      const jar = Object.fromEntries(cookie.split('; ').filter(Boolean).map((x) => x.split('=')));
      if (v) jar[k] = v;
      else delete jar[k];
      cookie = Object.entries(jar).map(([a, b]) => `${a}=${b}`).join('; ');
    }
    if (raw) return res;
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return { call, setCookie: (c) => (cookie = c) };
}

test('full flow: signup, post, like, comment, share, feed', async () => {
  const a = client();
  const b = client();

  let r = await a.call('POST', '/api/auth/signup', { username: 'alice', password: 'password1' });
  assert.equal(r.status, 201);
  assert.equal((await a.call('GET', '/api/me')).body.user.username, 'alice');

  r = await b.call('POST', '/api/auth/signup', { username: 'alice', password: 'password1' });
  assert.equal(r.status, 409);
  r = await b.call('POST', '/api/auth/signup', { username: 'bob', password: 'short' });
  assert.equal(r.status, 400);
  r = await b.call('POST', '/api/auth/signup', { username: 'bob', password: 'password2' });
  assert.equal(r.status, 201);

  // Posting needs login and some content.
  assert.equal((await client().call('POST', '/api/posts', new FormData())).status, 401);
  let fd = new FormData();
  fd.set('title', 'Nothing to see');
  assert.equal((await a.call('POST', '/api/posts', fd)).status, 400);

  fd = new FormData();
  fd.set('title', 'My Sprig game');
  fd.set('program', 'sprig');
  fd.set('repo_url', 'github.com/alice/game');
  fd.set('demo_url', 'javascript:alert(1)');
  assert.equal((await a.call('POST', '/api/posts', fd)).status, 400, 'javascript: URLs rejected');

  fd.delete('demo_url');
  fd.set('media', new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }), 'shot.png');
  r = await a.call('POST', '/api/posts', fd);
  assert.equal(r.status, 201);
  const post = r.body.post;
  assert.equal(post.repo_url, 'https://github.com/alice/game');
  assert.equal(post.program.slug, 'sprig');
  assert.equal(post.media_type, 'image');
  assert.equal((await fetch(base + post.media_url)).status, 200);

  // Like (idempotent) and unlike.
  r = await b.call('POST', `/api/posts/${post.id}/like`);
  assert.deepEqual(r.body, { liked: true, like_count: 1 });
  r = await b.call('POST', `/api/posts/${post.id}/like`);
  assert.equal(r.body.like_count, 1);
  r = await a.call('POST', `/api/posts/${post.id}/like`);
  assert.equal(r.body.like_count, 2);
  r = await a.call('DELETE', `/api/posts/${post.id}/like`);
  assert.deepEqual(r.body, { liked: false, like_count: 1 });

  // Comments.
  r = await b.call('POST', `/api/posts/${post.id}/comments`, { body: '  so cool  ' });
  assert.equal(r.status, 201);
  assert.equal(r.body.comment.body, 'so cool');
  const commentId = r.body.comment.id;
  assert.equal((await b.call('POST', `/api/posts/${post.id}/comments`, { body: '   ' })).status, 400);
  r = await a.call('GET', `/api/posts/${post.id}/comments`);
  assert.equal(r.body.comments.length, 1);
  assert.equal(r.body.comments[0].mine, false);

  // Share counter works without login.
  r = await client().call('POST', `/api/posts/${post.id}/share`);
  assert.equal(r.body.share_count, 1);

  // Feed.
  for (const sort of ['hot', 'new', 'lost']) {
    r = await b.call('GET', `/api/posts?sort=${sort}`);
    assert.equal(r.body.posts.length, 1, sort);
    const p = r.body.posts[0];
    assert.equal(p.liked, true);
    assert.equal(p.like_count, 1);
    assert.equal(p.comment_count, 1);
  }
  assert.equal((await b.call('GET', '/api/posts?program=sprig')).body.posts.length, 1);
  assert.equal((await b.call('GET', '/api/posts?program=juice')).body.posts.length, 0);
  assert.equal((await b.call('GET', '/api/posts?user=bob')).body.posts.length, 0);

  // Programs + profile.
  r = await b.call('GET', '/api/programs');
  assert.equal(r.body.programs.find((p) => p.slug === 'sprig').post_count, 1);
  r = await b.call('GET', '/api/users/alice');
  assert.deepEqual(r.body.user.stats, { posts: 1, likes: 1 });

  // Post owner may delete others' comments on their post; others may not delete the post.
  assert.equal((await b.call('DELETE', `/api/posts/${post.id}`)).status, 403);
  assert.equal((await a.call('DELETE', `/api/comments/${commentId}`)).status, 200);
  assert.equal((await a.call('DELETE', `/api/posts/${post.id}`)).status, 200);
  assert.equal((await a.call('GET', `/api/posts/${post.id}`)).status, 404);
});

test('rejects non-media uploads', async () => {
  const c = client();
  await c.call('POST', '/api/auth/signup', { username: 'carol', password: 'password3' });
  const fd = new FormData();
  fd.set('title', 'x');
  fd.set('media', new Blob(['<script>'], { type: 'text/html' }), 'x.html');
  assert.equal((await c.call('POST', '/api/posts', fd)).status, 400);
});

test('login / logout', async () => {
  const c = client();
  await c.call('POST', '/api/auth/signup', { username: 'dave', password: 'password4' });
  await c.call('POST', '/api/auth/logout');
  assert.equal((await c.call('GET', '/api/me')).body.user, null);
  assert.equal((await c.call('POST', '/api/auth/login', { username: 'dave', password: 'nope' })).status, 401);
  assert.equal((await c.call('POST', '/api/auth/login', { username: 'DAVE', password: 'password4' })).status, 200);
});

test('Slack: state check, sign up via Slack, then link refuses a second account', async () => {
  const c = client();
  let res = await c.call('GET', '/auth/slack/start', undefined, { raw: true });
  assert.equal(res.status, 302);
  const loc = new URL(res.headers.get('location'));
  assert.equal(loc.host, 'slack.com');
  assert.equal(loc.searchParams.get('team'), 'T0266FRGM');
  const stateParam = loc.searchParams.get('state');

  // Wrong state is rejected.
  res = await c.call('GET', '/auth/slack/callback?code=x&state=wrong', undefined, { raw: true });
  assert.match(res.headers.get('location'), /slack_error=bad_state/);

  // Fresh start, correct state: creates an account linked to Slack.
  res = await c.call('GET', '/auth/slack/start', undefined, { raw: true });
  const st = new URL(res.headers.get('location')).searchParams.get('state');
  assert.notEqual(st, stateParam);
  res = await c.call('GET', `/auth/slack/callback?code=x&state=${st}`, undefined, { raw: true });
  assert.match(res.headers.get('location'), /^\/u\/slacky_mcslack/);
  const me = (await c.call('GET', '/api/me')).body.user;
  assert.equal(me.slack.id, 'U123');
  assert.equal(me.slack.name, 'Slacky McSlack');
  // Slack-only accounts cannot unlink (they'd be locked out).
  assert.equal((await c.call('DELETE', '/api/me/slack')).status, 400);

  // A different HackTok user trying to link the same Slack account is refused.
  const d = client();
  await d.call('POST', '/api/auth/signup', { username: 'erin', password: 'password5' });
  res = await d.call('GET', '/auth/slack/start', undefined, { raw: true });
  const st2 = new URL(res.headers.get('location')).searchParams.get('state');
  res = await d.call('GET', `/auth/slack/callback?code=x&state=${st2}`, undefined, { raw: true });
  assert.match(res.headers.get('location'), /slack_error=already_linked/);
});

test('post pages server-render Open Graph tags for Slack unfurls', async () => {
  const c = client();
  await c.call('POST', '/api/auth/signup', { username: 'frank', password: 'password6' });
  const fd = new FormData();
  fd.set('title', '<b>Robot</b> arm');
  fd.set('repo_url', 'https://github.com/frank/arm');
  const { body } = await c.call('POST', '/api/posts', fd);
  const html = await (await fetch(`${base}/p/${body.post.id}`)).text();
  assert.match(html, /og:title" content="&lt;b&gt;Robot&lt;\/b&gt; arm · HackTok"/);
  assert.doesNotMatch(html, /<b>Robot/);
});

test('video links: YouTube/Instagram/TikTok are embedded, other links rejected, duplicates refused', async () => {
  const { parseVideoLink, embedSrc } = await import('../src/embeds.js');
  assert.equal(parseVideoLink('https://youtu.be/abcDEF12345').source, 'https://www.youtube.com/shorts/abcDEF12345');
  assert.equal(parseVideoLink('https://www.youtube.com/watch?v=abcDEF12345&t=3').id, 'abcDEF12345');
  assert.equal(parseVideoLink('https://www.instagram.com/hackclub/reel/C1x2y3z4/').provider, 'instagram');
  assert.equal(parseVideoLink('https://www.tiktok.com/@hackclub/video/7312345678901234567').provider, 'tiktok');
  assert.equal(parseVideoLink('https://vimeo.com/123456'), null);
  assert.match(embedSrc('https://www.youtube.com/shorts/abcDEF12345'), /youtube-nocookie\.com\/embed\/abcDEF12345\?autoplay=1&mute=1/);

  const c = client();
  await c.call('POST', '/api/auth/signup', { username: 'grace', password: 'password7' });
  const post = (url) => {
    const fd = new FormData();
    fd.set('title', 'A short');
    fd.set('video_url', url);
    return c.call('POST', '/api/posts', fd);
  };
  let r = await post('youtube.com/shorts/abcDEF12345');
  assert.equal(r.status, 201);
  assert.equal(r.body.post.media_type, 'embed');
  assert.equal(r.body.post.thumbnail_url, 'https://i.ytimg.com/vi/abcDEF12345/hqdefault.jpg');
  assert.equal((await post('https://youtu.be/abcDEF12345')).status, 409);
  assert.equal((await post('https://vimeo.com/123456')).status, 400);
});
