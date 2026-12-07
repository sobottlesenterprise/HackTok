import type { FeedPage, Me, ReportedPost } from '@hacktok/shared';
import { describe, expect, it } from 'vitest';
import { api, createPost, json, signedInUser } from './helpers';

const reportPost = (postId: string, token: string, reason = 'Spam') =>
  api(`/api/posts/${postId}/report`, { method: 'POST', token, json: { reason } });

const inFeed = async (postId: string, token: string) =>
  (await json<FeedPage>(await api('/api/posts?sort=new', { token }))).posts.some(
    (p) => p.id === postId,
  );

describe('reports', () => {
  it('hides a post after 3 different people report it', async () => {
    const author = await signedInUser();
    const postId = await createPost(author.id);
    const [a, b, c] = await Promise.all([signedInUser(), signedInUser(), signedInUser()]);

    expect((await reportPost(postId, author.token)).status).toBe(400); // not your own
    expect((await reportPost(postId, a!.token)).status).toBe(200);
    expect((await reportPost(postId, a!.token, 'Changed my mind: spam')).status).toBe(200);
    expect((await reportPost(postId, b!.token)).status).toBe(200);
    expect(await inFeed(postId, author.token)).toBe(true); // two people so far

    expect((await reportPost(postId, c!.token)).status).toBe(200);
    expect(await inFeed(postId, author.token)).toBe(false);

    // The author can still open it, and sees it is hidden.
    const own = await json<{ post: { status: string } }>(
      await api(`/api/posts/${postId}`, { token: author.token }),
    );
    expect(own.post.status).toBe('hidden');
    expect((await api(`/api/posts/${postId}`)).status).toBe(404);
  });

  it('needs a reason and a signed-in user', async () => {
    const author = await signedInUser();
    const postId = await createPost(author.id);
    const other = await signedInUser();
    expect(
      (await api(`/api/posts/${postId}/report`, { method: 'POST', json: { reason: 'x' } })).status,
    ).toBe(401);
    expect((await reportPost(postId, other.token, '   ')).status).toBe(400);
  });
});

describe('moderators', () => {
  it('see reported posts, and can hide or restore them', async () => {
    const admin = await signedInUser({ role: 'admin' });
    const user = await signedInUser();
    const author = await signedInUser();
    const postId = await createPost(author.id, { title: 'Reported one' });
    await reportPost(postId, user.token, 'Not a project');

    expect((await api('/api/admin/reports', { token: user.token })).status).toBe(403);
    expect((await api('/api/admin/reports')).status).toBe(401);

    const { reports } = await json<{ reports: ReportedPost[] }>(
      await api('/api/admin/reports', { token: admin.token }),
    );
    const entry = reports.find((r) => r.post.id === postId);
    expect(entry).toMatchObject({ status: 'live', reportCount: 1, reasons: ['Not a project'] });

    const setStatus = (status: string, token = admin.token) =>
      api(`/api/admin/posts/${postId}/status`, { method: 'POST', token, json: { status } });

    expect((await setStatus('hidden', user.token)).status).toBe(403);
    expect((await setStatus('hidden')).status).toBe(200);
    expect(await inFeed(postId, admin.token)).toBe(false);

    expect((await setStatus('live')).status).toBe(200);
    expect(await inFeed(postId, admin.token)).toBe(true);
    const after = await json<{ reports: ReportedPost[] }>(
      await api('/api/admin/reports', { token: admin.token }),
    );
    expect(after.reports.some((r) => r.post.id === postId)).toBe(false); // reports cleared

    expect((await setStatus('pending')).status).toBe(400);
  });

  it('are flagged on /api/me', async () => {
    const admin = await signedInUser({ role: 'admin' });
    const user = await signedInUser();
    const meOf = async (token: string) =>
      (await json<{ user: Me }>(await api('/api/me', { token }))).user.isAdmin;
    expect(await meOf(admin.token)).toBe(true);
    expect(await meOf(user.token)).toBe(false);
  });
});
