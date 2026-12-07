import { env } from 'cloudflare:workers';
import type { Comment, FeedPage, Post } from '@hacktok/shared';
import { describe, expect, it } from 'vitest';
import { api, createPost, json, signedInUser } from './helpers';

describe('feed', () => {
  it('lists only live posts, newest first, and pages without repeats', async () => {
    const author = await signedInUser();
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) ids.push(await createPost(author.id, { ageHours: i }));
    await createPost(author.id, { status: 'pending' });
    await createPost(author.id, { status: 'hidden' });

    const first = await json<FeedPage>(
      await api(`/api/posts?sort=new&user=${author.username}`, { token: author.token }),
    );
    expect(first.posts.map((p) => p.id)).toEqual(ids.slice(0, 10));
    expect(first.nextCursor).toBeTruthy();

    const second = await json<FeedPage>(
      await api(`/api/posts?sort=new&user=${author.username}&cursor=${first.nextCursor}`, {
        token: author.token,
      }),
    );
    expect(second.posts.map((p) => p.id)).toEqual(ids.slice(10));
    expect(second.nextCursor).toBeNull();
  });

  it('shuffles hot posts consistently per seed and changes order between rounds', async () => {
    const author = await signedInUser();
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) ids.push(await createPost(author.id, { program: 'juice' }));

    const first = await json<FeedPage>(
      await api('/api/posts?program=juice&seed=123', { token: author.token }),
    );
    expect(first.nextCursor).toBeTruthy();
    const second = await json<FeedPage>(
      await api(`/api/posts?program=juice&seed=123&cursor=${first.nextCursor}`, {
        token: author.token,
      }),
    );
    const sameRound = [...first.posts, ...second.posts].map((p) => p.id);
    expect(sameRound).toHaveLength(12);
    expect(new Set(sameRound)).toEqual(new Set(ids));

    const repeat = await json<FeedPage>(
      await api('/api/posts?program=juice&seed=123', { token: author.token }),
    );
    expect(repeat.posts.map((p) => p.id)).toEqual(first.posts.map((p) => p.id));

    const nextRound = await json<FeedPage>(
      await api('/api/posts?program=juice&seed=456', { token: author.token }),
    );
    expect(nextRound.posts.map((p) => p.id)).not.toEqual(first.posts.map((p) => p.id));
  });

  it('filters by program and rejects unknown ones', async () => {
    const author = await signedInUser();
    const sprig = await createPost(author.id, { program: 'sprig' });
    await createPost(author.id, { program: 'blot' });
    const page = await json<FeedPage>(
      await api(`/api/posts?program=sprig&user=${author.username}`, { token: author.token }),
    );
    expect(page.posts.map((p) => p.id)).toEqual([sprig]);
    expect(page.posts[0]?.program).toBe('sprig');
    expect((await api('/api/posts?program=not-a-program')).status).toBe(400);
  });

  it('returns media as absolute URLs served by /media', async () => {
    const author = await signedInUser();
    const id = await createPost(author.id, { slides: ['seed/a b.webp', 'seed/c.webp'] });
    const { post } = await json<{ post: Post }>(await api(`/api/posts/${id}`));
    expect(post.slides).toEqual([
      'http://localhost/media/seed/a%20b.webp',
      'http://localhost/media/seed/c.webp',
    ]);
    expect(post.thumbUrl).toBe(post.slides[0]);
    expect(post.author.username).toBe(author.username);
  });
});

describe('a single post', () => {
  it('hides pending posts from everyone but their author', async () => {
    const author = await signedInUser();
    const other = await signedInUser();
    const id = await createPost(author.id, { status: 'pending' });
    expect((await api(`/api/posts/${id}`)).status).toBe(404);
    expect((await api(`/api/posts/${id}`, { token: other.token })).status).toBe(404);
    const mine = await api(`/api/posts/${id}`, { token: author.token });
    expect(mine.status).toBe(200);
    expect((await json<{ post: Post }>(mine)).post.mine).toBe(true);
  });

  it('can be deleted by its author or an admin, and its files go with it', async () => {
    const author = await signedInUser();
    const other = await signedInUser();
    const admin = await signedInUser({ role: 'admin' });
    const key = `test/delete-${author.id}.webp`;
    await env.MEDIA.put(key, 'image bytes');
    const id = await createPost(author.id, { slides: [key] });

    expect((await api(`/api/posts/${id}`, { method: 'DELETE' })).status).toBe(401);
    expect((await api(`/api/posts/${id}`, { method: 'DELETE', token: other.token })).status).toBe(
      403,
    );
    expect((await api(`/api/posts/${id}`, { method: 'DELETE', token: author.token })).status).toBe(
      204,
    );
    expect(await env.MEDIA.head(key)).toBeNull();
    expect((await api(`/api/posts/${id}`)).status).toBe(404);

    const second = await createPost(author.id);
    expect(
      (await api(`/api/posts/${second}`, { method: 'DELETE', token: admin.token })).status,
    ).toBe(204);
  });
});

describe('likes', () => {
  it('counts each user once and can be undone', async () => {
    const author = await signedInUser();
    const fan = await signedInUser();
    const id = await createPost(author.id);
    const path = `/api/posts/${id}/like`;

    expect((await api(path, { method: 'POST' })).status).toBe(401);
    expect(await json(await api(path, { method: 'POST', token: fan.token }))).toEqual({
      likeCount: 1,
      likedByMe: true,
    });
    // liking twice changes nothing
    expect(
      (await json<{ likeCount: number }>(await api(path, { method: 'POST', token: fan.token })))
        .likeCount,
    ).toBe(1);
    await api(path, { method: 'POST', token: author.token });

    const { post } = await json<{ post: Post }>(
      await api(`/api/posts/${id}`, { token: fan.token }),
    );
    expect(post.likeCount).toBe(2);
    expect(post.likedByMe).toBe(true);

    expect(await json(await api(path, { method: 'DELETE', token: fan.token }))).toEqual({
      likeCount: 1,
      likedByMe: false,
    });
  });
});

describe('comments', () => {
  it('adds, lists and deletes comments with the right permissions', async () => {
    const author = await signedInUser();
    const commenter = await signedInUser();
    const stranger = await signedInUser();
    const id = await createPost(author.id);
    const path = `/api/posts/${id}/comments`;

    expect((await api(path, { method: 'POST', json: { body: 'hi' } })).status).toBe(401);
    expect(
      (await api(path, { method: 'POST', token: commenter.token, json: { body: '   ' } })).status,
    ).toBe(400);
    expect(
      (await api(path, { method: 'POST', token: commenter.token, json: { body: 'x'.repeat(501) } }))
        .status,
    ).toBe(400);

    const created = await api(path, {
      method: 'POST',
      token: commenter.token,
      json: { body: '  this is so cool!  ' },
    });
    expect(created.status).toBe(201);
    const { comment } = await json<{ comment: Comment }>(created);
    expect(comment.body).toBe('this is so cool!');
    expect(comment.author.username).toBe(commenter.username);
    expect(comment.mine).toBe(true);

    const second = await json<{ comment: Comment }>(
      await api(path, { method: 'POST', token: stranger.token, json: { body: 'nice' } }),
    );

    const list = await json<{ comments: Comment[] }>(await api(path));
    expect(list.comments.map((c) => c.body)).toEqual(['this is so cool!', 'nice']);
    const { post } = await json<{ post: Post }>(await api(`/api/posts/${id}`));
    expect(post.commentCount).toBe(2);

    // a stranger can't delete someone else's comment; the post's author can
    expect(
      (await api(`/api/comments/${comment.id}`, { method: 'DELETE', token: stranger.token }))
        .status,
    ).toBe(403);
    expect(
      (await api(`/api/comments/${comment.id}`, { method: 'DELETE', token: author.token })).status,
    ).toBe(204);
    // and commenters can delete their own
    expect(
      (await api(`/api/comments/${second.comment.id}`, { method: 'DELETE', token: stranger.token }))
        .status,
    ).toBe(204);
    const after = await json<{ post: Post }>(await api(`/api/posts/${id}`));
    expect(after.post.commentCount).toBe(0);
  });
});

describe('shares', () => {
  it('counts shares without needing a session', async () => {
    const author = await signedInUser();
    const id = await createPost(author.id);
    expect(await json(await api(`/api/posts/${id}/share`, { method: 'POST' }))).toEqual({
      shareCount: 1,
    });
    expect(await json(await api(`/api/posts/${id}/share`, { method: 'POST' }))).toEqual({
      shareCount: 2,
    });
  });
});

describe('profiles and programs', () => {
  it('shows a public profile with its post count', async () => {
    const author = await signedInUser();
    await createPost(author.id);
    await createPost(author.id, { status: 'pending' });
    const res = await json<{ user: { username: string }; postCount: number }>(
      await api(`/api/users/${author.username}`),
    );
    expect(res.user.username).toBe(author.username);
    expect(res.postCount).toBe(1);
    expect((await api('/api/users/nobody_here_123')).status).toBe(404);
  });

  it('lists programs with live post counts, "Other" last', async () => {
    const author = await signedInUser();
    await createPost(author.id, { program: 'athena' });
    const { programs } = await json<{ programs: { slug: string; postCount: number }[] }>(
      await api('/api/programs'),
    );
    expect(programs.find((p) => p.slug === 'athena')?.postCount).toBeGreaterThanOrEqual(1);
    expect(programs.at(-1)?.slug).toBe('other');
  });
});
