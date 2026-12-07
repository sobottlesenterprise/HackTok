import { env } from 'cloudflare:workers';
import type { FeedPage, HackatimeProjects, Project } from '@hacktok/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, createPost, json, signedInUser } from './helpers';

/** Answers Hackatime stats requests like the real API would. */
function stubHackatime(handler: (url: URL) => Response) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== 'hackatime.hackclub.com') throw new Error(`Unexpected fetch ${url}`);
    return handler(url);
  });
}

const stats = (projects: { name: string; total_seconds: number }[]) =>
  Response.json({ data: { total_seconds: 0, projects } });

async function withSlack(slackId: string) {
  const u = await signedInUser();
  await env.DB.prepare('UPDATE user SET slack_id = ? WHERE id = ?').bind(slackId, u.id).run();
  return u;
}

afterEach(() => vi.restoreAllMocks());

describe('projects', () => {
  it('creates a project and attaches posts to it', async () => {
    const me = await signedInUser();
    const res = await api('/api/projects', {
      method: 'POST',
      token: me.token,
      json: { title: 'Robot arm', description: 'It waves', program: 'juice', repoUrl: '' },
    });
    expect(res.status).toBe(201);
    const { project } = await json<{ project: Project }>(res);
    expect(project).toMatchObject({
      title: 'Robot arm',
      mine: true,
      hackatime: null,
      repoUrl: null,
    });

    const postId = await createPost(me.id);
    await env.DB.prepare('UPDATE post SET project_id = ? WHERE id = ?')
      .bind(project.id, postId)
      .run();

    const page = await json<FeedPage>(
      await api(`/api/posts?sort=new&project=${project.id}`, { token: me.token }),
    );
    expect(page.posts.map((p) => p.id)).toEqual([postId]);
    expect(page.posts[0]?.project).toEqual({ id: project.id, title: 'Robot arm' });

    const one = await json<{ project: Project }>(await api(`/api/projects/${project.id}`));
    expect(one.project.postCount).toBe(1);

    const list = await json<{ projects: Project[] }>(
      await api(`/api/users/${me.username}/projects`),
    );
    expect(list.projects.map((p) => p.id)).toEqual([project.id]);
  });

  it('only the owner can edit or delete, and posts outlive the project', async () => {
    const me = await signedInUser();
    const other = await signedInUser();
    const { project } = await json<{ project: Project }>(
      await api('/api/projects', { method: 'POST', token: me.token, json: { title: 'Mine' } }),
    );
    const edit = await api(`/api/projects/${project.id}`, {
      method: 'PATCH',
      token: other.token,
      json: { title: 'Stolen' },
    });
    expect(edit.status).toBe(404);

    const postId = await createPost(me.id);
    await env.DB.prepare('UPDATE post SET project_id = ? WHERE id = ?')
      .bind(project.id, postId)
      .run();
    expect(
      (await api(`/api/projects/${project.id}`, { method: 'DELETE', token: me.token })).status,
    ).toBe(204);
    const row = await env.DB.prepare('SELECT project_id FROM post WHERE id = ?')
      .bind(postId)
      .first();
    expect(row?.project_id).toBeNull();
  });

  it("won't attach a new post to someone else's project", async () => {
    const owner = await signedInUser();
    const me = await signedInUser();
    const { project } = await json<{ project: Project }>(
      await api('/api/projects', { method: 'POST', token: owner.token, json: { title: 'Theirs' } }),
    );
    const res = await api('/api/posts', {
      method: 'POST',
      token: me.token,
      json: {
        kind: 'slideshow',
        title: 'Hi',
        projectId: project.id,
        slides: [{ type: 'image/png', size: 10 }],
      },
    });
    expect(res.status).toBe(404);
  });
});

describe('Hackatime', () => {
  it('shows hours for the linked project and caches them', async () => {
    const me = await withSlack('U_HOURS');
    const fetch = stubHackatime((url) => {
      expect(url.pathname).toBe('/api/v1/users/U_HOURS/stats');
      expect(url.searchParams.get('filter_by_project')).toBe('robot-arm');
      return stats([{ name: 'robot-arm', total_seconds: 7200.4 }]);
    });
    const { project } = await json<{ project: Project }>(
      await api('/api/projects', {
        method: 'POST',
        token: me.token,
        json: { title: 'Robot arm', hackatimeProject: 'robot-arm' },
      }),
    );
    expect(project.hackatime).toEqual({ project: 'robot-arm', seconds: 7200, status: 'ok' });

    await api(`/api/projects/${project.id}`);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('says so when stats are private', async () => {
    const me = await withSlack('U_PRIVATE');
    stubHackatime(() =>
      Response.json({ error: 'user has disabled public stats' }, { status: 403 }),
    );
    const { project } = await json<{ project: Project }>(
      await api('/api/projects', {
        method: 'POST',
        token: me.token,
        json: { title: 'Secret', hackatimeProject: 'secret' },
      }),
    );
    expect(project.hackatime).toEqual({ project: 'secret', seconds: null, status: 'private' });
  });

  it('lists my Hackatime projects, most time first', async () => {
    const me = await withSlack('U_LIST');
    stubHackatime(() =>
      stats([
        { name: 'small', total_seconds: 10 },
        { name: 'big', total_seconds: 1000 },
        { name: 'Other', total_seconds: 500 },
      ]),
    );
    const body = await json<HackatimeProjects>(
      await api('/api/me/hackatime/projects', { token: me.token }),
    );
    expect(body).toEqual({ status: 'ok', projects: ['big', 'small'] });
  });

  it('is "unlinked" without a Slack ID', async () => {
    const me = await signedInUser();
    const body = await json<HackatimeProjects>(
      await api('/api/me/hackatime/projects', { token: me.token }),
    );
    expect(body).toEqual({ status: 'unlinked', projects: [] });
  });
});
