import type { HackatimeStatus } from '@hacktok/shared';

/**
 * Hackatime (https://hackatime.hackclub.com) tracks coding time per project. Its stats are
 * public unless the person turned that off, so no API key is needed: we look people up by
 * the Slack ID Hack Club Auth gave us.
 */
const BASE = 'https://hackatime.hackclub.com/api/v1';

/** How long fetched hours are reused before asking Hackatime again. */
export const HACKATIME_TTL_MS = 60 * 60 * 1000;

type Stats = { data?: { projects?: { name: string; total_seconds: number }[] } };

async function stats(slackId: string, project?: string) {
  const url = new URL(`${BASE}/users/${encodeURIComponent(slackId)}/stats`);
  url.searchParams.set('features', 'projects');
  if (project) url.searchParams.set('filter_by_project', project);
  try {
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'HackTok' },
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 403) return { status: 'private' as const };
    if (res.status === 404) return { status: 'missing' as const };
    if (!res.ok) return { status: 'error' as const };
    const body = (await res.json()) as Stats;
    return { status: 'ok' as const, projects: body.data?.projects ?? [] };
  } catch {
    return { status: 'error' as const };
  }
}

/** Seconds spent on one project, or why we can't say. */
export async function projectSeconds(
  slackId: string,
  project: string,
): Promise<{ status: HackatimeStatus; seconds: number | null }> {
  const r = await stats(slackId, project);
  if (r.status !== 'ok') return { status: r.status, seconds: null };
  const match = r.projects.find((p) => p.name.toLowerCase() === project.toLowerCase());
  return match
    ? { status: 'ok', seconds: Math.round(match.total_seconds) }
    : { status: 'missing', seconds: null };
}

/** The person's Hackatime project names, most time first. */
export async function projectNames(
  slackId: string,
): Promise<{ status: HackatimeStatus; projects: string[] }> {
  const r = await stats(slackId);
  if (r.status !== 'ok') return { status: r.status, projects: [] };
  const projects = [...r.projects]
    .sort((a, b) => b.total_seconds - a.total_seconds)
    .map((p) => p.name)
    .filter((n) => n && n !== 'Other')
    .slice(0, 50);
  return { status: 'ok', projects };
}
