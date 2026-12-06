import { Hono } from 'hono';
import type { AppEnv } from '../context';

/**
 * Streams uploaded files from R2, with Range support so videos can seek.
 * Object keys are random and never reused, so responses can be cached forever.
 */
export const media = new Hono<AppEnv>().get('/:key{.+}', async (c) => {
  const key = decodeURIComponent(c.req.param('key'));
  const obj = await c.env.MEDIA.get(key, {
    range: c.req.raw.headers,
    onlyIf: c.req.raw.headers,
  });
  if (!obj) return c.json({ error: 'Not found' }, 404);

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set('etag', obj.httpEtag);
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', 'public, max-age=31536000, immutable');

  // Precondition matched (If-None-Match etc.): no body.
  if (!('body' in obj)) return new Response(null, { status: 304, headers });

  const range = obj.range as { offset?: number; length?: number; suffix?: number } | undefined;
  if (range && c.req.header('range')) {
    const start = range.suffix !== undefined ? obj.size - range.suffix : (range.offset ?? 0);
    const length = range.suffix ?? range.length ?? obj.size - start;
    headers.set('content-range', `bytes ${start}-${start + length - 1}/${obj.size}`);
    headers.set('content-length', String(length));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set('content-length', String(obj.size));
  return new Response(obj.body, { status: 200, headers });
});
