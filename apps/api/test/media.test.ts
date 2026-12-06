import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import { api } from './helpers';

const text = async (res: Response) => new TextDecoder().decode(await res.arrayBuffer());

describe('/media', () => {
  it('serves R2 files with caching headers and byte ranges for video seeking', async () => {
    await env.MEDIA.put('test/clip.mp4', '0123456789', {
      httpMetadata: { contentType: 'video/mp4' },
    });

    const full = await api('/media/test/clip.mp4');
    expect(full.status).toBe(200);
    expect(full.headers.get('content-type')).toBe('video/mp4');
    expect(full.headers.get('accept-ranges')).toBe('bytes');
    expect(full.headers.get('cache-control')).toContain('immutable');
    expect(await text(full)).toBe('0123456789');

    const part = await api('/media/test/clip.mp4', { headers: { range: 'bytes=2-5' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 2-5/10');
    expect(await text(part)).toBe('2345');

    const tail = await api('/media/test/clip.mp4', { headers: { range: 'bytes=-3' } });
    expect(tail.status).toBe(206);
    expect(tail.headers.get('content-range')).toBe('bytes 7-9/10');
    expect(await text(tail)).toBe('789');
  });

  it('404s for missing files', async () => {
    expect((await api('/media/nope.webp')).status).toBe(404);
  });
});

describe('CORS', () => {
  it('lets the web app call the API with cookies, and nobody else', async () => {
    const ok = await api('/api/health', { headers: { origin: 'http://localhost:8081' } });
    expect(ok.headers.get('access-control-allow-origin')).toBe('http://localhost:8081');
    expect(ok.headers.get('access-control-allow-credentials')).toBe('true');
    const evil = await api('/api/health', { headers: { origin: 'https://evil.example' } });
    expect(evil.headers.get('access-control-allow-origin')).toBeNull();
  });
});
