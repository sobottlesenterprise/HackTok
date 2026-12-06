import { env } from 'cloudflare:workers';
import type { FeedPage, Me, Post, Profile } from '@hacktok/shared';
import { describe, expect, it } from 'vitest';
import { api, createPost, json, signedInUser } from './helpers';

describe('follows', () => {
  it('follows and unfollows, with counts on the profile', async () => {
    const me = await signedInUser();
    const them = await signedInUser();

    let res = await api(`/api/users/${them.username}/follow`, { method: 'POST', token: me.token });
    expect(await json(res)).toEqual({ followedByMe: true, followerCount: 1 });
    // Following twice changes nothing.
    res = await api(`/api/users/${them.username}/follow`, { method: 'POST', token: me.token });
    expect(await json(res)).toEqual({ followedByMe: true, followerCount: 1 });

    const profile = await json<Profile>(
      await api(`/api/users/${them.username}`, { token: me.token }),
    );
    expect(profile).toMatchObject({
      followerCount: 1,
      followingCount: 0,
      followedByMe: true,
      isMe: false,
    });
    const mine = await json<Profile>(await api(`/api/users/${me.username}`, { token: me.token }));
    expect(mine).toMatchObject({ followerCount: 0, followingCount: 1, isMe: true });

    res = await api(`/api/users/${them.username}/follow`, { method: 'DELETE', token: me.token });
    expect(await json(res)).toEqual({ followedByMe: false, followerCount: 0 });
  });

  it("can't follow yourself, and needs sign-in", async () => {
    const me = await signedInUser();
    expect(
      (await api(`/api/users/${me.username}/follow`, { method: 'POST', token: me.token })).status,
    ).toBe(400);
    expect((await api(`/api/users/${me.username}/follow`, { method: 'POST' })).status).toBe(401);
  });

  it('the following feed only has people I follow, and posts say so', async () => {
    const me = await signedInUser();
    const followed = await signedInUser();
    const stranger = await signedInUser();
    const theirs = await createPost(followed.id);
    await createPost(stranger.id);
    await api(`/api/users/${followed.username}/follow`, { method: 'POST', token: me.token });

    const page = await json<FeedPage>(await api('/api/posts?sort=following', { token: me.token }));
    expect(page.posts.map((p) => p.id)).toEqual([theirs]);
    expect(page.posts[0]?.followingAuthor).toBe(true);

    expect((await api('/api/posts?sort=following')).status).toBe(401);
  });
});

describe('saves', () => {
  it('saves privately and lists saved posts newest save first', async () => {
    const me = await signedInUser();
    const author = await signedInUser();
    const a = await createPost(author.id);
    const b = await createPost(author.id);

    for (const id of [a, b]) {
      const res = await api(`/api/posts/${id}/save`, { method: 'POST', token: me.token });
      expect(await json(res)).toEqual({ savedByMe: true });
      await new Promise((r) => setTimeout(r, 5));
    }
    const page = await json<FeedPage>(await api('/api/posts?sort=saved', { token: me.token }));
    expect(page.posts.map((p) => p.id)).toEqual([b, a]);
    expect(page.posts.every((p) => p.savedByMe)).toBe(true);

    // Someone else sees nothing saved.
    const other = await signedInUser();
    const theirs = await json<FeedPage>(await api('/api/posts?sort=saved', { token: other.token }));
    expect(theirs.posts).toEqual([]);
    const seen = await json<{ post: Post }>(await api(`/api/posts/${a}`, { token: other.token }));
    expect(seen.post.savedByMe).toBe(false);

    await api(`/api/posts/${a}/save`, { method: 'DELETE', token: me.token });
    const after = await json<FeedPage>(await api('/api/posts?sort=saved', { token: me.token }));
    expect(after.posts.map((p) => p.id)).toEqual([b]);
  });
});

describe('profile settings', () => {
  it('saves links and hides the Slack button', async () => {
    const me = await signedInUser();
    await env.DB.prepare('UPDATE user SET slack_id = ? WHERE id = ?').bind('U123ABC', me.id).run();

    let profile = await json<Profile>(await api(`/api/users/${me.username}`));
    expect(profile.slackUrl).toBe('https://hackclub.slack.com/team/U123ABC');

    const res = await api('/api/me', {
      method: 'PATCH',
      token: me.token,
      json: { bio: 'I build robots', links: ['https://example.com'], hideSlack: true },
    });
    const { user } = await json<{ user: Me }>(res);
    expect(user).toMatchObject({
      bio: 'I build robots',
      links: ['https://example.com'],
      hideSlack: true,
    });

    profile = await json<Profile>(await api(`/api/users/${me.username}`));
    expect(profile.slackUrl).toBeNull();
    expect(profile.links).toEqual(['https://example.com']);
  });

  it('rejects bad or too many links', async () => {
    const me = await signedInUser();
    const bad = await api('/api/me', {
      method: 'PATCH',
      token: me.token,
      json: { links: ['javascript:alert(1)'] },
    });
    expect(bad.status).toBe(400);
    const many = await api('/api/me', {
      method: 'PATCH',
      token: me.token,
      json: { links: ['https://a.com', 'https://b.com', 'https://c.com', 'https://d.com'] },
    });
    expect(many.status).toBe(400);
  });
});
