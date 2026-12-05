// HackTok frontend — no build step, no framework.
const $ = (sel, el = document) => el.querySelector(sel);
const view = $('#view');

/** Tiny DOM builder. Strings become text nodes, so user content is never parsed as HTML. */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object')
      for (const [sk, sv] of Object.entries(v)) sk.startsWith('--') ? el.style.setProperty(sk, sv) : (el.style[sk] = sv);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

const state = { me: null, config: { slackEnabled: false }, programs: [], sort: 'hot' };

async function api(path, opts = {}) {
  const init = { method: opts.method || 'GET', headers: {} };
  if (opts.form) init.body = opts.form;
  else if (opts.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }
  const res = await fetch(path, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

const fmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));
function ago(ts) {
  const s = Date.now() / 1000 - ts;
  if (s < 60) return 'just now';
  for (const [d, u] of [[31536000, 'y'], [2592000, 'mo'], [86400, 'd'], [3600, 'h'], [60, 'm']])
    if (s >= d) return `${Math.floor(s / d)}${u} ago`;
}
function avatar(user, cls = '') {
  if (user.avatar) return h('img', { class: `avatar ${cls}`, src: user.avatar, alt: '' });
  return h('div', { class: `avatar ${cls}`, 'aria-hidden': 'true' }, (user.display_name || user.username || '?')[0].toUpperCase());
}
const slackBadge = (u) => (u.slack_verified || u.slack ? h('span', { class: 'badge', title: 'Hack Club Slack connected' }, '# slack') : null);

function requireLogin(why) {
  if (state.me) return true;
  toast(why || 'Log in to do that');
  navigate(`/login?next=${encodeURIComponent(location.pathname)}`);
  return false;
}

// ---------------- router ----------------
function navigate(url, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState']({}, '', url);
  route();
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (a && !e.metaKey && !e.ctrlKey && a.origin === location.origin) {
    e.preventDefault();
    navigate(a.pathname + a.search);
  }
  const act = e.target.closest('[data-action]');
  if (act) {
    e.preventDefault();
    if (act.dataset.action === 'programs') navigate('/programs');
    if (act.dataset.action === 'me') navigate(state.me ? `/u/${state.me.username}` : '/login');
  }
});
window.addEventListener('popstate', route);

$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-sort]');
  if (!b) return;
  state.sort = b.dataset.sort;
  const p = location.pathname.startsWith('/program/') ? location.pathname : '/';
  navigate(p);
});

function setChrome({ tabs = false, nav = null, filter = null }) {
  $('#tabs').hidden = !tabs;
  for (const b of $('#tabs').children) b.classList.toggle('active', b.dataset.sort === state.sort);
  for (const a of document.querySelectorAll('.bottombar [data-nav]')) a.classList.toggle('active', a.dataset.nav === nav);
  const f = $('#filter');
  f.replaceChildren();
  f.hidden = !filter;
  if (filter) f.append(filter);
}

let teardown = () => {};
function route() {
  teardown();
  teardown = () => {};
  closeSheet();
  const path = location.pathname;
  let m;
  if (path === '/' || path === '') return showFeed({});
  if ((m = path.match(/^\/program\/([\w-]+)$/))) return showFeed({ program: m[1] });
  if ((m = path.match(/^\/p\/(\d+)$/))) return showFeed({ first: Number(m[1]) });
  if ((m = path.match(/^\/u\/(\w+)$/))) return showProfile(m[1]);
  if (path === '/new') return showNew();
  if (path === '/login') return showLogin();
  if (path === '/programs') return showPrograms();
  view.replaceChildren(h('div', { class: 'empty' }, h('div', {}, h('h2', {}, 'Page not found'), h('a', { href: '/', 'data-link': true }, 'Back to the feed'))));
}

// ---------------- feed ----------------
function showFeed({ program, first }) {
  const prog = program && state.programs.find((p) => p.slug === program);
  setChrome({
    tabs: true,
    nav: program ? 'programs' : 'home',
    filter: program
      ? h('a', { class: 'chip', href: '/', 'data-link': true, style: { '--c': prog?.color } }, `${prog?.name ?? program}  ✕`)
      : null,
  });
  const feed = h('div', { class: 'feed' });
  view.replaceChildren(feed);
  let offset = 0;
  let loading = false;
  let done = false;
  const seen = new Set();

  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        // Embedded players (YouTube/Instagram/TikTok) only exist while on screen,
        // so a long feed doesn't load (or play) dozens of iframes at once.
        en.target.embed?.(en.isIntersecting);
        en.target.slideshow?.(en.isIntersecting);
        const v = $('video', en.target);
        if (!v) continue;
        if (en.isIntersecting) v.play().catch(() => {});
        else v.pause();
      }
    },
    { threshold: 0.6 }
  );
  const sentinelIo = new IntersectionObserver((e) => e[0].isIntersecting && load(), { rootMargin: '200%' });
  const sentinel = h('div', { style: { height: '1px' } });
  teardown = () => {
    io.disconnect();
    sentinelIo.disconnect();
  };

  const add = (post) => {
    if (seen.has(post.id) || !post.media_type) return; // text-only posts from older versions aren't shown
    seen.add(post.id);
    const s = slide(post);
    feed.insertBefore(s, sentinel);
    io.observe(s);
  };

  async function load() {
    if (loading || done) return;
    loading = true;
    try {
      const q = new URLSearchParams({ sort: state.sort, offset });
      if (program) q.set('program', program);
      const { posts, next_offset } = await api(`/api/posts?${q}`);
      posts.forEach(add);
      if (next_offset == null) done = true;
      else offset = next_offset;
      if (!seen.size) feed.replaceChildren(emptyFeed(program));
    } catch (e) {
      toast(e.message);
    } finally {
      loading = false;
    }
  }

  feed.append(sentinel);
  (async () => {
    if (first) {
      try {
        add((await api(`/api/posts/${first}`)).post);
      } catch {
        toast('That post is gone. Here is the feed instead.');
      }
    }
    sentinelIo.observe(sentinel);
  })();
}

function emptyFeed(program) {
  return h(
    'div',
    { class: 'empty' },
    h(
      'div',
      {},
      h('h2', {}, program ? 'Nothing here yet' : 'No projects yet'),
      h('p', {}, 'Be the first to post what you made.'),
      h('a', { class: 'btn', href: '/new', 'data-link': true }, '+ Post a project')
    )
  );
}

const PROVIDERS = { 'youtube.com': 'YouTube', 'instagram.com': 'Instagram', 'tiktok.com': 'TikTok' };
const providerName = (url) => PROVIDERS[new URL(url).hostname.replace(/^www\./, '')] ?? 'source';

function slide(post) {
  const stage = h('div', { class: 'stage' });
  const section = h('section', { class: 'slide' }, stage);
  let video = null;

  if (post.media_type === 'embed' && post.embed_url) {
    const poster = h('div', { class: 'embed-poster', style: post.thumbnail_url ? { backgroundImage: `url("${post.thumbnail_url}")` } : {} },
      h('span', {}, '▶'));
    stage.append(poster);
    let frame = null;
    section.embed = (visible) => {
      if (visible && !frame) {
        frame = h('iframe', {
          class: 'embed', src: post.embed_url, title: post.title, loading: 'lazy',
          allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: true,
          referrerpolicy: 'strict-origin-when-cross-origin',
        });
        stage.prepend(frame);
      } else if (!visible && frame) {
        frame.remove();
        frame = null;
      }
    };
  } else if (post.media_type === 'video') {
    video = h('video', { src: post.media_url, loop: true, muted: true, playsInline: true, preload: 'metadata' });
    video.muted = true;
    const mute = h('button', { class: 'mute', onclick: (e) => {
      e.stopPropagation();
      video.muted = !video.muted;
      mute.textContent = video.muted ? '🔇 tap for sound' : '🔊';
    } }, '🔇 tap for sound');
    stage.append(video, mute);
  } else if (post.media_type === 'slideshow') {
    const imgs = post.slides;
    const track = h('div', { class: 'slides' }, imgs.map((src, i) =>
      h('div', { class: 'slide-img' },
        h('img', { class: 'blur', src, alt: '' }),
        h('img', { class: 'media', src, alt: `${post.title} (${i + 1}/${imgs.length})`, loading: i ? 'lazy' : 'eager' }))));
    stage.append(track);
    if (imgs.length > 1) {
      const dots = h('div', { class: 'dots' }, imgs.map(() => h('span')));
      const counter = h('div', { class: 'counter' });
      const go = (i) => track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
      const current = () => (track.clientWidth ? Math.round(track.scrollLeft / track.clientWidth) : 0);
      const prev = h('button', { class: 'nav prev', 'aria-label': 'Previous image', onclick: () => { stopAuto(); go(current() - 1); } }, '‹');
      const next = h('button', { class: 'nav next', 'aria-label': 'Next image', onclick: () => { stopAuto(); go(current() + 1); } }, '›');
      const update = () => {
        const c = current();
        [...dots.children].forEach((d, i) => d.classList.toggle('on', i === c));
        counter.textContent = `${c + 1}/${imgs.length}`;
        prev.hidden = c === 0;
        next.hidden = c === imgs.length - 1;
      };
      track.addEventListener('scroll', update, { passive: true });
      update();
      stage.append(dots, counter, prev, next);
      // Auto-advance while on screen, like a photo-mode post; stops once you swipe yourself.
      let timer = null;
      let userTook = false;
      const stopAuto = () => { userTook = true; clearInterval(timer); };
      track.addEventListener('pointerdown', stopAuto);
      track.addEventListener('touchstart', stopAuto, { passive: true });
      section.slideshow = (visible) => {
        clearInterval(timer);
        if (visible && !userTook) timer = setInterval(() => go((current() + 1) % imgs.length), 3500);
      };
    }
  }

  // Tap: pause/play video. Double-tap: like.
  let lastTap = 0;
  stage.addEventListener('click', (e) => {
    if (e.target.closest('a, button')) return;
    const now = Date.now();
    if (now - lastTap < 300) {
      lastTap = 0;
      const r = stage.getBoundingClientRect();
      const heart = h('div', { class: 'heart-pop', style: { left: `${e.clientX - r.left}px`, top: `${e.clientY - r.top}px` } }, '❤️');
      stage.append(heart);
      setTimeout(() => heart.remove(), 700);
      if (!post.liked) toggleLike();
      return;
    }
    lastTap = now;
    if (video) setTimeout(() => lastTap && (video.paused ? video.play() : video.pause()), 300);
  });

  const caption = post.caption && h('p', { class: 'caption', onclick: () => caption.classList.toggle('open') }, post.caption);
  stage.append(
    h('div', { class: 'overlay' },
      h('a', { class: 'author', href: `/u/${post.author.username}`, 'data-link': true },
        `@${post.author.username}`, slackBadge(post.author), h('span', { class: 'muted', style: { fontWeight: 400 } }, `· ${ago(post.created_at)}`)),
      h('h2', { class: 'post-title' }, post.title),
      caption)
  );

  const likeCount = h('span', {}, fmt(post.like_count));
  const likeBtn = h('button', { class: post.liked ? 'liked' : '', 'aria-label': 'Like', onclick: () => toggleLike() },
    h('span', { class: 'ico' }, post.liked ? '♥' : '♡'), likeCount);
  const commentCount = h('span', {}, fmt(post.comment_count));
  const shareCount = h('span', {}, fmt(post.share_count));

  async function toggleLike() {
    if (!requireLogin('Log in to like projects')) return;
    const was = post.liked;
    post.liked = !was;
    post.like_count += was ? -1 : 1;
    render();
    try {
      const r = await api(`/api/posts/${post.id}/like`, { method: was ? 'DELETE' : 'POST' });
      Object.assign(post, r);
    } catch (e) {
      post.liked = was;
      post.like_count += was ? 1 : -1;
      toast(e.message);
    }
    render();
  }
  function render() {
    likeBtn.classList.toggle('liked', post.liked);
    $('.ico', likeBtn).textContent = post.liked ? '♥' : '♡';
    likeCount.textContent = fmt(post.like_count);
    commentCount.textContent = fmt(post.comment_count);
    shareCount.textContent = fmt(post.share_count);
  }

  stage.append(
    h('div', { class: 'rail' },
      h('a', { href: `/u/${post.author.username}`, 'data-link': true, 'aria-label': `@${post.author.username}` }, avatar(post.author)),
      likeBtn,
      h('button', { 'aria-label': 'Comments', onclick: () => openComments(post, () => render()) },
        h('span', { class: 'ico' }, '💬'), commentCount),
      h('button', { 'aria-label': 'Links', onclick: () => openLinks(post) },
        h('span', { class: 'ico' }, '🔗'), h('span', {}, String(postLinks(post).length))),
      h('button', { 'aria-label': 'Share', onclick: () => share(post, render) },
        h('span', { class: 'ico' }, '↗'), shareCount))
  );
  return section;
}

// ---------------- links panel ----------------
function postLinks(post) {
  const ext = (url, label, icon) => ({ url, label, icon, sub: url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), external: true });
  return [
    post.program && { url: `/program/${post.program.slug}`, label: post.program.name, sub: 'Program: see more projects from it', icon: '◎', color: post.program.color },
    post.demo_url && ext(post.demo_url, 'Project demo', '▶'),
    post.repo_url && ext(post.repo_url, /github\.com/.test(post.repo_url) ? 'GitHub' : 'Code', '</>'),
    post.video_url && ext(post.video_url, `Original on ${providerName(post.video_url)}`, '↗'),
  ].filter(Boolean);
}

function openLinks(post) {
  const links = postLinks(post);
  const list = h('div', { class: 'list' },
    links.length
      ? links.map((l) => h('a', {
          class: 'link-row', href: l.url,
          ...(l.external ? { target: '_blank', rel: 'noopener noreferrer' } : { 'data-link': true }),
        },
          h('span', { class: 'link-ico', style: l.color ? { background: l.color } : {} }, l.icon),
          h('span', { class: 'link-text' }, h('b', {}, l.label), h('small', {}, l.sub)),
          h('span', { class: 'muted' }, l.external ? '↗' : '›')))
      : h('p', { class: 'muted' }, 'No links on this post.'));
  openSheet('Links', list);
}

function openSheet(titleText, body, footer) {
  closeSheet();
  const back = h('div', { class: 'sheet-back', onclick: closeSheet });
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': typeof titleText === 'string' ? titleText : 'Comments' },
    h('header', {}, titleText, h('button', { onclick: closeSheet, 'aria-label': 'Close' }, '×')), body, footer);
  sheetEls = [back, sheet];
  document.body.append(back, sheet);
}

async function share(post, render) {
  const url = `${location.origin}/p/${post.id}`;
  let shared = false;
  try {
    if (navigator.share) {
      await navigator.share({ title: post.title, text: `${post.title} on HackTok`, url });
      shared = true;
    } else {
      await navigator.clipboard.writeText(url);
      toast('Link copied — paste it in #ship or #scrapbook!');
      shared = true;
    }
  } catch (e) {
    if (e.name !== 'AbortError') {
      prompt('Copy this link:', url);
      shared = true;
    }
  }
  if (shared) {
    const r = await api(`/api/posts/${post.id}/share`, { method: 'POST' }).catch(() => null);
    if (r) {
      post.share_count = r.share_count;
      render();
    }
  }
}

// ---------------- comments sheet ----------------
let sheetEls = null;
function closeSheet() {
  if (!sheetEls) return;
  sheetEls.forEach((el) => el.remove());
  sheetEls = null;
}
async function openComments(post, onChange) {
  closeSheet();
  const list = h('div', { class: 'list' }, h('p', { class: 'muted' }, 'Loading…'));
  const title = h('span', {}, `${post.comment_count} comments`);
  const input = h('input', { type: 'text', maxLength: 500, placeholder: state.me ? 'Say something nice…' : 'Log in to comment', 'aria-label': 'Comment' });
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    if (!requireLogin('Log in to comment')) return;
    const body = input.value.trim();
    if (!body) return;
    input.disabled = true;
    try {
      const { comment } = await api(`/api/posts/${post.id}/comments`, { method: 'POST', body: { body } });
      if (!list.querySelector('.comment')) list.replaceChildren();
      list.append(commentEl(comment));
      list.scrollTop = list.scrollHeight;
      input.value = '';
      post.comment_count++;
      title.textContent = `${post.comment_count} comments`;
      onChange();
    } catch (err) {
      toast(err.message);
    } finally {
      input.disabled = false;
      input.focus();
    }
  } }, input, h('button', { class: 'btn', type: 'submit' }, 'Post'));

  const commentEl = (c) => {
    const el = h('div', { class: 'comment' },
      avatar(c.author, 'sm'),
      h('div', { style: { flex: 1, minWidth: 0 } },
        h('a', { class: 'who', href: `/u/${c.author.username}`, 'data-link': true }, `@${c.author.username} `, slackBadge(c.author), ` · ${ago(c.created_at)}`),
        h('p', {}, c.body)),
      (c.mine || state.me?.username === post.author.username) &&
        h('button', { class: 'del', 'aria-label': 'Delete comment', onclick: async () => {
          try {
            await api(`/api/comments/${c.id}`, { method: 'DELETE' });
            el.remove();
            post.comment_count--;
            title.textContent = `${post.comment_count} comments`;
            onChange();
          } catch (err) { toast(err.message); }
        } }, 'delete'));
    return el;
  };

  openSheet(title, list, form);
  try {
    const { comments } = await api(`/api/posts/${post.id}/comments`);
    list.replaceChildren(...(comments.length ? comments.map(commentEl) : [h('p', { class: 'muted' }, 'No comments yet. Start the conversation!')]));
  } catch (e) {
    list.replaceChildren(h('p', { class: 'error' }, e.message));
  }
}
document.addEventListener('keydown', (e) => e.key === 'Escape' && closeSheet());

// ---------------- new post ----------------
function showNew() {
  setChrome({});
  if (!state.me) return navigate('/login?next=/new', { replace: true });
  const err = h('p', { class: 'error' });
  const preview = h('div', { class: 'preview' });
  const fileInput = h('input', { type: 'file', name: 'media', multiple: true, accept: 'video/*,image/png,image/jpeg,image/webp,image/gif', hidden: true });
  const drop = h('div', { class: 'drop', tabIndex: 0, onclick: () => fileInput.click(), onkeydown: (e) => e.key === 'Enter' && fileInput.click() },
    h('div', {}, '📹 Add a video, or 🖼️ pick up to 10 images for a slideshow'),
    h('small', {}, 'Vertical (9:16) looks best. Max 60 MB per file.'), preview);
  fileInput.addEventListener('change', () => {
    const files = [...fileInput.files];
    preview.replaceChildren();
    drop.classList.toggle('has', files.length > 0);
    err.textContent = '';
    if (!files.length) return;
    if (files.some((f) => f.type.startsWith('video/')) && files.length > 1)
      err.textContent = 'Pick one video, or up to 10 images, not both.';
    else if (files.length > 10) err.textContent = 'A slideshow can have at most 10 images.';
    for (const f of files) {
      const url = URL.createObjectURL(f);
      preview.append(f.type.startsWith('video/') ? h('video', { src: url, muted: true, autoplay: true, loop: true, playsInline: true }) : h('img', { src: url, alt: '' }));
    }
    if (files.length > 1) preview.append(h('small', { class: 'muted' }, `Slideshow: ${files.length} images, in this order`));
  });

  const select = h('select', { name: 'program' }, h('option', { value: '' }, 'Not part of a program'),
    state.programs.map((p) => h('option', { value: p.slug }, p.name)));
  const submit = h('button', { class: 'btn', type: 'submit' }, 'Post it');
  const form = h('form', { class: 'form card', onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = '';
    submit.disabled = true;
    submit.textContent = 'Posting…';
    try {
      const { post } = await api('/api/posts', { method: 'POST', form: new FormData(form) });
      toast('Shipped! 🚀');
      navigate(`/p/${post.id}`);
    } catch (e2) {
      err.textContent = e2.message;
      submit.disabled = false;
      submit.textContent = 'Post it';
    }
  } },
    drop, fileInput,
    h('label', {}, 'Or paste a video link', h('input', { type: 'text', inputmode: 'url', name: 'video_url', placeholder: 'YouTube Short, Instagram Reel or TikTok link' }),
      h('small', {}, 'It gets embedded, so the views and credit stay with the original post.')),
    h('label', {}, 'Title', h('input', { type: 'text', name: 'title', required: true, maxLength: 100, placeholder: 'A synth made of potatoes' })),
    h('label', {}, 'Caption', h('textarea', { name: 'caption', maxLength: 2000, placeholder: 'What is it, how did you build it, what broke?' })),
    h('label', {}, 'Program', select, h('small', {}, 'Which Hack Club program or YSWS was this for?')),
    h('label', {}, 'Demo link', h('input', { type: 'text', inputmode: 'url', name: 'demo_url', placeholder: 'https://…' })),
    h('label', {}, 'Repo link', h('input', { type: 'text', inputmode: 'url', name: 'repo_url', placeholder: 'https://github.com/…' })),
    err, submit);
  view.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'inner' }, h('h1', {}, 'Post a project'), form)));
}

// ---------------- login ----------------
function showLogin() {
  setChrome({ nav: 'me' });
  const next = new URLSearchParams(location.search).get('next');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  if (state.me) return navigate(safeNext, { replace: true });
  let mode = 'login';
  const err = h('p', { class: 'error' });
  const nameRow = h('label', { hidden: true }, 'Display name', h('input', { type: 'text', name: 'display_name', maxLength: 50 }));
  const submit = h('button', { class: 'btn', type: 'submit' }, 'Log in');
  const seg = h('div', { class: 'seg' },
    h('button', { type: 'button', class: 'active', onclick: () => setMode('login') }, 'Log in'),
    h('button', { type: 'button', onclick: () => setMode('signup') }, 'Sign up'));
  function setMode(m) {
    mode = m;
    seg.children[0].classList.toggle('active', m === 'login');
    seg.children[1].classList.toggle('active', m === 'signup');
    nameRow.hidden = m === 'login';
    submit.textContent = m === 'login' ? 'Log in' : 'Create account';
    err.textContent = '';
  }
  const form = h('form', { class: 'form', onsubmit: async (e) => {
    e.preventDefault();
    err.textContent = '';
    const body = Object.fromEntries(new FormData(form));
    try {
      const { user } = await api(`/api/auth/${mode}`, { method: 'POST', body });
      state.me = user;
      toast(`Hey @${user.username} 👋`);
      navigate(safeNext, { replace: true });
    } catch (e2) {
      err.textContent = e2.message;
    }
  } },
    seg,
    h('label', {}, 'Username', h('input', { type: 'text', name: 'username', required: true, autocomplete: 'username', maxLength: 24 })),
    nameRow,
    h('label', {}, 'Password', h('input', { type: 'password', name: 'password', required: true, autocomplete: 'current-password', minLength: 8 })),
    err, submit);

  const slackBtn = state.config.slackEnabled
    ? h('a', { class: 'btn slack', href: '/auth/slack/start' }, '# Continue with Hack Club Slack')
    : h('button', { class: 'btn slack', disabled: true, title: 'The server admin has not set up Slack yet' }, '# Hack Club Slack (not set up)');

  view.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'inner' },
    h('h1', {}, 'Welcome to HackTok'),
    h('p', { class: 'muted' }, 'Every Hack Club project deserves to be found. Post yours, find others.'),
    h('div', { class: 'card form' }, slackBtn, h('div', { class: 'divider' }, 'or'), form))));
}

// ---------------- profile ----------------
async function showProfile(username) {
  const mine = state.me?.username === username;
  setChrome({ nav: mine ? 'me' : null });
  view.replaceChildren(h('div', { class: 'page' }, h('p', { class: 'muted' }, 'Loading…')));
  let user, posts;
  try {
    [{ user }, { posts }] = await Promise.all([
      api(`/api/users/${username}`),
      api(`/api/posts?sort=new&user=${encodeURIComponent(username)}`),
    ]);
  } catch (e) {
    view.replaceChildren(h('div', { class: 'empty' }, h('h2', {}, e.status === 404 ? 'No such hacker' : e.message)));
    return;
  }

  const slackBox = (() => {
    if (user.slack)
      return h('div', { class: 'row' },
        h('span', { class: 'badge' }, `# ${user.slack.name ?? 'slack'}`),
        h('a', { class: 'muted', href: `https://hackclub.slack.com/team/${user.slack.id}`, target: '_blank', rel: 'noopener' }, 'DM on Slack'),
        mine && h('button', { class: 'btn ghost', onclick: async () => {
          try {
            state.me = (await api('/api/me/slack', { method: 'DELETE' })).user;
            showProfile(username);
          } catch (e) { toast(e.message); }
        } }, 'Unlink'));
    if (!mine) return null;
    return state.config.slackEnabled
      ? h('a', { class: 'btn slack', href: '/auth/slack/start' }, '# Connect Hack Club Slack')
      : h('span', { class: 'muted' }, 'Slack linking is not set up on this server yet.');
  })();

  const editor = mine && h('details', { class: 'card', style: { marginTop: '12px' } },
    h('summary', {}, 'Edit profile'),
    (() => {
      const f = h('form', { class: 'form', style: { marginTop: '12px' }, onsubmit: async (e) => {
        e.preventDefault();
        try {
          state.me = (await api('/api/me', { method: 'PATCH', body: Object.fromEntries(new FormData(f)) })).user;
          toast('Saved');
          showProfile(username);
        } catch (err) { toast(err.message); }
      } },
        h('label', {}, 'Display name', h('input', { type: 'text', name: 'display_name', value: user.display_name, maxLength: 50 })),
        h('label', {}, 'Bio', h('textarea', { name: 'bio', maxLength: 300 }, user.bio)),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'submit' }, 'Save'),
          h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
            await api('/api/auth/logout', { method: 'POST' });
            state.me = null;
            navigate('/');
          } }, 'Log out')));
      return f;
    })());

  const tile = (p) => {
    const a = h('a', { class: 'tile', href: `/p/${p.id}`, 'data-link': true });
    if (!p.media_type) return null;
    if (p.slides.length) a.append(h('img', { src: p.slides[0], alt: '', loading: 'lazy' }), p.slides.length > 1 && h('span', { class: 'tile-badge' }, `▤ ${p.slides.length}`));
    else if (p.thumbnail_url) a.append(h('img', { src: p.thumbnail_url, alt: '', loading: 'lazy', onerror: (e) => e.target.remove() }));
    else if (p.media_type === 'video') a.append(h('video', { src: `${p.media_url}#t=0.5`, muted: true, preload: 'metadata' }));
    a.append(h('div', { class: 't' }, p.title, h('span', {}, `♥ ${fmt(p.like_count)}  💬 ${fmt(p.comment_count)}`)));
    return a;
  };

  view.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'inner' },
    h('div', { class: 'profile-head' },
      avatar({ ...user, avatar: user.slack?.avatar }, 'lg'),
      h('div', {},
        h('h1', {}, user.display_name),
        h('div', { class: 'muted' }, `@${user.username}`),
        h('div', { class: 'stats' }, h('span', {}, h('b', {}, fmt(user.stats.posts)), user.stats.posts === 1 ? ' post' : ' posts'), h('span', {}, h('b', {}, fmt(user.stats.likes)), user.stats.likes === 1 ? ' like' : ' likes')))),
    user.bio && h('p', {}, user.bio),
    slackBox,
    editor,
    posts.length
      ? h('div', { class: 'grid' }, posts.map(tile))
      : h('p', { class: 'muted', style: { marginTop: '24px' } }, mine ? 'You have not posted anything yet. Hit + to ship something!' : 'No posts yet.'))));
}

// ---------------- programs ----------------
async function showPrograms() {
  setChrome({ nav: 'programs' });
  const { programs } = await api('/api/programs');
  state.programs = programs;
  view.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'inner' },
    h('h1', {}, 'Programs'),
    h('p', { class: 'muted' }, 'Projects built for Hack Club programs and You Ship, We Ship events.'),
    h('div', { class: 'programs' }, programs.map((p) =>
      h('a', { class: 'program-card', href: `/program/${p.slug}`, 'data-link': true, style: { '--c': p.color } },
        p.name, h('span', {}, `${p.post_count} project${p.post_count === 1 ? '' : 's'}`)))))));
}

// ---------------- boot ----------------
(async () => {
  const [me, config, programs] = await Promise.all([
    api('/api/me').catch(() => ({ user: null })),
    api('/api/config').catch(() => ({})),
    api('/api/programs').catch(() => ({ programs: [] })),
  ]);
  state.me = me.user;
  state.config = { ...state.config, ...config };
  state.programs = programs.programs;

  const params = new URLSearchParams(location.search);
  const slackErr = params.get('slack_error');
  if (slackErr) {
    const msgs = {
      not_configured: 'Slack linking is not set up on this server yet.',
      wrong_workspace: 'That was not the Hack Club Slack workspace.',
      already_linked: 'That Slack account is already linked to another HackTok account.',
      access_denied: 'Slack sign-in was cancelled.',
    };
    toast(msgs[slackErr] || 'Slack sign-in failed, try again.');
  }
  if (params.get('slack') === 'linked') toast('Hack Club Slack connected ✅');
  if (slackErr || params.get('slack')) history.replaceState({}, '', location.pathname);
  route();
})();
