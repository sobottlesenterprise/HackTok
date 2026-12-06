import type { PostRow } from '@hacktok/db';

/** How many recent posts the randomized "hot" feed considers. */
export const HOT_CANDIDATES = 300;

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
