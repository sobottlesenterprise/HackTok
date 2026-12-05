// Turns links to YouTube Shorts, Instagram Reels and TikToks into embeddable players.
// We embed instead of re-uploading, so the original creator keeps the views and the credit.

/** Returns { provider, id, source } for a supported video link, or null. */
export function parseVideoLink(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www\.|m\.)/, '');
  const parts = u.pathname.split('/').filter(Boolean);
  const ok = (id) => typeof id === 'string' && /^[\w-]{5,40}$/.test(id);

  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    let id = null;
    if (['shorts', 'embed', 'live'].includes(parts[0])) id = parts[1];
    else if (parts[0] === 'watch') id = u.searchParams.get('v');
    if (ok(id)) return { provider: 'youtube', id, source: `https://www.youtube.com/shorts/${id}` };
  }
  if (host === 'youtu.be' && ok(parts[0]))
    return { provider: 'youtube', id: parts[0], source: `https://www.youtube.com/shorts/${parts[0]}` };

  if (host === 'instagram.com') {
    const i = parts.findIndex((p) => ['reel', 'reels', 'p', 'tv'].includes(p));
    if (i >= 0 && ok(parts[i + 1]))
      return { provider: 'instagram', id: parts[i + 1], source: `https://www.instagram.com/reel/${parts[i + 1]}/` };
  }

  if (host === 'tiktok.com') {
    const i = parts.indexOf('video');
    if (i >= 0 && /^\d{6,25}$/.test(parts[i + 1] ?? ''))
      return { provider: 'tiktok', id: parts[i + 1], source: u.origin + u.pathname };
  }
  return null;
}

/** The iframe src for a stored video link. */
export function embedSrc(source) {
  const v = parseVideoLink(source);
  if (!v) return null;
  if (v.provider === 'youtube')
    return `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&mute=1&loop=1&playlist=${v.id}&playsinline=1&rel=0&modestbranding=1`;
  if (v.provider === 'instagram') return `https://www.instagram.com/reel/${v.id}/embed/`;
  if (v.provider === 'tiktok') return `https://www.tiktok.com/embed/v2/${v.id}`;
  return null;
}

export function thumbnailFor(source) {
  const v = parseVideoLink(source);
  return v?.provider === 'youtube' ? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` : null;
}
