import type { PostRow } from '@hacktok/db';

/** How many recent posts "hot" ranks. Keeps D1 row reads bounded as the feed grows. */
export const HOT_CANDIDATES = 300;

/**
 * Engagement that decays with age, so new projects get a chance.
 * Comments count double: they take more effort than a like.
 */
export function hotScore(
  p: Pick<PostRow, 'likeCount' | 'commentCount' | 'shareCount' | 'createdAt'>,
  now = Date.now(),
) {
  const hours = Math.max(0, now - p.createdAt.getTime()) / 3_600_000;
  return (1 + p.likeCount + 2 * p.commentCount + p.shareCount) / (hours + 2) ** 1.2;
}

/** "new" feed cursor: the last post's time and id, so pages never repeat or skip. */
export function encodeNewCursor(p: Pick<PostRow, 'createdAt' | 'id'>) {
  return `${p.createdAt.getTime()}_${p.id}`;
}

export function decodeNewCursor(cursor: string | undefined) {
  if (!cursor) return null;
  const i = cursor.indexOf('_');
  const ms = Number(cursor.slice(0, i));
  const id = cursor.slice(i + 1);
  return i > 0 && Number.isFinite(ms) && id ? { createdAt: new Date(ms), id } : null;
}

/** "hot" feed cursor: an offset into the ranked list. */
export function decodeOffset(cursor: string | undefined) {
  const n = Number.parseInt(cursor ?? '0', 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, HOT_CANDIDATES) : 0;
}
