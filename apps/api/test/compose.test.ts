import { env } from 'cloudflare:workers';
import type { CreatedPost, FeedPage, Post } from '@hacktok/shared';
import { describe, expect, it } from 'vitest';
import { cleanupPendingPosts } from '../src/cleanup';
import { api, createPost, json, signedInUser } from './helpers';

const bytes = (n: number, fill = 7) => new Uint8Array(n).fill(fill);

function upload(url: string, token: string, body: Uint8Array, type: string) {
  const path = new URL(url).pathname;
  return api(path, {
    method: 'PUT',
    token,
    body,
    headers: { 'content-type': type, 'content-length': String(body.byteLength) },
  });
}

const details = { title: 'My Sprig game', caption: 'Took a week', program: 'sprig' };

describe('posting a video', () => {
  it('goes pending → uploaded → live, and only then shows in the feed', async () => {
    const { token } = await signedInUser();
    const created = await api('/api/posts', {
      method: 'POST',
      token,
      json: {
        ...details,
        kind: 'video',
        video: { type: 'video/mp4', size: 64 },
        thumb: { type: 'image/jpeg', size: 16 },
      },
    });
    expect(created.status).toBe(201);
    const { id, uploads } = await json<CreatedPost>(created);
    expect(uploads.map((u) => u.slot).sort()).toEqual(['thumb', 'video']);
    const video = uploads.find((u) => u.slot === 'video')!;
    const thumb = uploads.find((u) => u.slot === 'thumb')!;
    expect(video.url).toBe(`http://localhost/api/posts/${id}/media/video`);

    // Not in the feed while pending, and can't be published before the files arrive.
    const before = await json<FeedPage>(await api('/api/posts?sort=new', { token }));
    expect(before.posts.some((p) => p.id === id)).toBe(false);
    const early = await api(`/api/posts/${id}/publish`, { method: 'POST', token });
    expect(early.status).toBe(409);

    // Wrong type or wrong size is refused.
    expect((await upload(video.url, token, bytes(64), 'video/webm')).status).toBe(415);
    expect((await upload(video.url, token, bytes(10), 'video/mp4')).status).toBe(400);

    expect((await upload(video.url, token, bytes(64), 'video/mp4')).status).toBe(204);
    expect((await upload(thumb.url, token, bytes(16), 'image/jpeg')).status).toBe(204);

    const published = await api(`/api/posts/${id}/publish`, { method: 'POST', token });
    expect(published.status).toBe(200);
    const { post } = await json<{ post: Post }>(published);
    expect(post.status).toBe('live');
    expect(post.videoUrl).toBe(`http://localhost/media/posts/${id}/video.mp4`);
    expect(post.thumbUrl).toBe(`http://localhost/media/posts/${id}/thumb.jpg`);

    const after = await json<FeedPage>(await api('/api/posts?sort=new', { token }));
    expect(after.posts[0]?.id).toBe(id);

    const file = await api(`/media/posts/${id}/video.mp4`);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toBe('video/mp4');
    expect((await file.arrayBuffer()).byteLength).toBe(64);

    // Publishing twice, or uploading after publishing, is refused.
    expect((await api(`/api/posts/${id}/publish`, { method: 'POST', token })).status).toBe(409);
    expect((await upload(video.url, token, bytes(64), 'video/mp4')).status).toBe(409);
  });

  it('keeps slideshow images in the order they were given', async () => {
    const { token } = await signedInUser();
    const res = await api('/api/posts', {
      method: 'POST',
      token,
      json: {
        ...details,
        kind: 'slideshow',
        slides: [
          { type: 'image/png', size: 8 },
          { type: 'image/webp', size: 9 },
        ],
      },
    });
    const { id, uploads } = await json<CreatedPost>(res);
    for (const u of uploads) {
      expect((await upload(u.url, token, bytes(u.size), u.type)).status).toBe(204);
    }
    const { post } = await json<{ post: Post }>(
      await api(`/api/posts/${id}/publish`, { method: 'POST', token }),
    );
    expect(post.slides).toEqual([
      `http://localhost/media/posts/${id}/slide-0.png`,
      `http://localhost/media/posts/${id}/slide-1.webp`,
    ]);
  });

  it('checks what is being posted', async () => {
    const { token } = await signedInUser();
    const post = (body: unknown) => api('/api/posts', { method: 'POST', token, json: body });

    expect((await api('/api/posts', { method: 'POST', json: { ...details } })).status).toBe(401);
    const badType = await post({
      ...details,
      kind: 'video',
      video: { type: 'video/avi', size: 9 },
    });
    expect(badType.status).toBe(400);
    expect((await json(badType)).error).toContain('MP4');
    const tooBig = await post({
      ...details,
      kind: 'video',
      video: { type: 'video/mp4', size: 60 * 1024 * 1024 },
    });
    expect((await json(tooBig)).error).toContain('50 MB');
    const tooMany = await post({
      ...details,
      kind: 'slideshow',
      slides: Array.from({ length: 11 }, () => ({ type: 'image/png', size: 1 })),
    });
    expect(tooMany.status).toBe(400);
    const noTitle = await post({ kind: 'slideshow', slides: [{ type: 'image/png', size: 1 }] });
    expect(noTitle.status).toBe(400);
  });

  it("does not let anyone else upload to or publish someone's post", async () => {
    const owner = await signedInUser();
    const other = await signedInUser();
    const { id, uploads } = await json<CreatedPost>(
      await api('/api/posts', {
        method: 'POST',
        token: owner.token,
        json: { ...details, kind: 'slideshow', slides: [{ type: 'image/png', size: 4 }] },
      }),
    );
    const slot = uploads[0]!;
    expect((await upload(slot.url, other.token, bytes(4), 'image/png')).status).toBe(404);
    expect(
      (await api(`/api/posts/${id}/publish`, { method: 'POST', token: other.token })).status,
    ).toBe(404);
    expect(
      (await api(`/api/posts/${id}/media/video`, { method: 'PUT', token: owner.token })).status,
    ).toBe(404);
  });
});

describe('daily posting limit', () => {
  it('allows 10 posts in 24 hours, counting only the last 24 hours', async () => {
    const { id, token } = await signedInUser();
    await createPost(id, { ageHours: 30 }); // too old to count
    for (let i = 0; i < 10; i++) await createPost(id, { ageHours: 1 });
    const res = await api('/api/posts', {
      method: 'POST',
      token,
      json: { ...details, kind: 'slideshow', slides: [{ type: 'image/png', size: 4 }] },
    });
    expect(res.status).toBe(429);
    expect((await json(res)).error).toContain('10 times a day');
  });
});

describe('cleanup job', () => {
  it('deletes posts never published after 24 hours, with their files', async () => {
    const { id: authorId } = await signedInUser();
    const stale = await createPost(authorId, { status: 'pending', ageHours: 25 });
    const fresh = await createPost(authorId, { status: 'pending', ageHours: 1 });
    const live = await createPost(authorId, { status: 'live', ageHours: 50 });
    await env.MEDIA.put(`posts/${stale}/video.mp4`, 'x');
    await env.MEDIA.put(`posts/${fresh}/video.mp4`, 'x');

    expect(await cleanupPendingPosts(env)).toBeGreaterThanOrEqual(1);

    const ids = (
      await env.DB.prepare('SELECT id FROM post WHERE id IN (?, ?, ?)')
        .bind(stale, fresh, live)
        .all<{ id: string }>()
    ).results.map((r) => r.id);
    expect(ids.sort()).toEqual([fresh, live].sort());
    expect(await env.MEDIA.head(`posts/${stale}/video.mp4`)).toBeNull();
    expect(await env.MEDIA.head(`posts/${fresh}/video.mp4`)).not.toBeNull();
  });
});
