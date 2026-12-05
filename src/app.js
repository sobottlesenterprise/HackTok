import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { tx } from './db.js';
import {
  SESSION_COOKIE,
  cookieString,
  createSession,
  destroySession,
  hashPassword,
  parseCookies,
  userForToken,
  verifyPassword,
} from './auth.js';
import { authorizeUrl, fetchSlackIdentity, newState } from './slack.js';
import { embedSrc, parseVideoLink, thumbnailFor } from './embeds.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const STATE_COOKIE = 'hacktok_slack_state';
const PAGE_SIZE = 10;
const MAX_SLIDES = 10;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

const LIMITS = { title: 100, caption: 2000, comment: 500, bio: 300, displayName: 50 };

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = (msg) => new HttpError(400, msg);

function cleanText(v, max, field, { required = false } = {}) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (required && !s) throw bad(`${field} is required`);
  if (s.length > max) throw bad(`${field} must be at most ${max} characters`);
  return s;
}

function cleanUrl(v, field) {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return null;
  let u;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    throw bad(`${field} is not a valid URL`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw bad(`${field} must be http(s)`);
  if (u.href.length > 500) throw bad(`${field} is too long`);
  return u.href;
}

function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    display_name: u.display_name,
    bio: u.bio,
    created_at: u.created_at,
    slack: u.slack_id
      ? { id: u.slack_id, name: u.slack_name, avatar: u.slack_avatar, team_id: u.slack_team_id }
      : null,
  };
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createApp({ db, uploadsDir, slack, secureCookies = false, fetchImpl = fetch }) {
  fs.mkdirSync(uploadsDir, { recursive: true });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '100kb' }));

  // --- session middleware ---
  app.use((req, res, next) => {
    req.cookies = parseCookies(req.headers.cookie);
    req.user = userForToken(db, req.cookies[SESSION_COOKIE]);
    next();
  });

  const requireUser = (req, _res, next) =>
    req.user ? next() : next(new HttpError(401, 'You need to log in first'));

  const login = (res, userId) => {
    const { token, maxAge } = createSession(db, userId);
    res.append('Set-Cookie', cookieString(SESSION_COOKIE, token, { maxAge, secure: secureCookies }));
  };

  // --- uploads ---
  const upload = multer({
    storage: multer.diskStorage({
      destination: uploadsDir,
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 6);
        cb(null, `${crypto.randomBytes(12).toString('hex')}${ext}`);
      },
    }),
    limits: { fileSize: 60 * 1024 * 1024, files: MAX_SLIDES },
    fileFilter: (_req, file, cb) => {
      // Raster images only: an uploaded SVG could run scripts when opened directly.
      if (/^video\//.test(file.mimetype) || IMAGE_TYPES.includes(file.mimetype)) cb(null, true);
      else cb(bad('Only videos and PNG/JPEG/WebP/GIF images can be uploaded'));
    },
  });

  // ---------------- config / auth ----------------
  app.get('/api/config', (_req, res) => {
    res.json({ slackEnabled: slack.enabled, slackTeamId: slack.teamId || null });
  });

  app.get('/api/me', (req, res) => res.json({ user: publicUser(req.user) }));

  app.post('/api/auth/signup', (req, res) => {
    const username = cleanText(req.body?.username, 24, 'Username', { required: true }).toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(username))
      throw bad('Username must be 3-24 letters, numbers or underscores');
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8) throw bad('Password must be at least 8 characters');
    const displayName =
      cleanText(req.body?.display_name, LIMITS.displayName, 'Display name') || username;
    if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username))
      throw new HttpError(409, 'That username is taken');
    const { lastInsertRowid } = db
      .prepare('INSERT INTO users (username, display_name, password_hash) VALUES (?, ?, ?)')
      .run(username, displayName, hashPassword(password));
    login(res, Number(lastInsertRowid));
    res.status(201).json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(lastInsertRowid)) });
  });

  app.post('/api/auth/login', (req, res) => {
    const username = String(req.body?.username ?? '').trim();
    const password = String(req.body?.password ?? '');
    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user || !verifyPassword(password, user.password_hash))
      throw new HttpError(401, 'Wrong username or password');
    login(res, user.id);
    res.json({ user: publicUser(user) });
  });

  app.post('/api/auth/logout', (req, res) => {
    destroySession(db, req.cookies[SESSION_COOKIE]);
    res.append('Set-Cookie', cookieString(SESSION_COOKIE, '', { maxAge: 0, secure: secureCookies }));
    res.json({ ok: true });
  });

  app.patch('/api/me', requireUser, (req, res) => {
    const displayName =
      req.body?.display_name !== undefined
        ? cleanText(req.body.display_name, LIMITS.displayName, 'Display name', { required: true })
        : req.user.display_name;
    const bio = req.body?.bio !== undefined ? cleanText(req.body.bio, LIMITS.bio, 'Bio') : req.user.bio;
    db.prepare('UPDATE users SET display_name = ?, bio = ? WHERE id = ?').run(displayName, bio, req.user.id);
    res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
  });

  app.delete('/api/me/slack', requireUser, (req, res) => {
    if (!req.user.password_hash)
      throw bad('Your account signs in with Slack only, so it cannot be unlinked');
    db.prepare(
      'UPDATE users SET slack_id = NULL, slack_team_id = NULL, slack_name = NULL, slack_avatar = NULL WHERE id = ?'
    ).run(req.user.id);
    res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
  });

  // ---------------- Slack OAuth ----------------
  app.get('/auth/slack/start', (_req, res) => {
    if (!slack.enabled) return res.redirect('/?slack_error=not_configured');
    const state = newState();
    res.append('Set-Cookie', cookieString(STATE_COOKIE, state, { maxAge: 600, secure: secureCookies }));
    res.redirect(authorizeUrl(slack, state));
  });

  app.get('/auth/slack/callback', async (req, res) => {
    res.append('Set-Cookie', cookieString(STATE_COOKIE, '', { maxAge: 0, secure: secureCookies }));
    const fail = (why) => res.redirect(`/?slack_error=${encodeURIComponent(why)}`);
    if (!slack.enabled) return fail('not_configured');
    if (req.query.error) return fail(String(req.query.error));
    const state = String(req.query.state ?? '');
    const expected = req.cookies[STATE_COOKIE];
    if (!state || !expected || state !== expected) return fail('bad_state');

    let identity;
    try {
      identity = await fetchSlackIdentity(slack, String(req.query.code ?? ''), fetchImpl);
    } catch (e) {
      console.error(e);
      return fail('slack_api');
    }
    if (slack.teamId && identity.teamId !== slack.teamId) return fail('wrong_workspace');

    const owner = db.prepare('SELECT * FROM users WHERE slack_id = ?').get(identity.slackId);
    const setSlack = (userId) =>
      db
        .prepare('UPDATE users SET slack_id = ?, slack_team_id = ?, slack_name = ?, slack_avatar = ? WHERE id = ?')
        .run(identity.slackId, identity.teamId, identity.name, identity.avatar, userId);

    if (req.user) {
      // Linking to an existing HackTok account.
      if (owner && owner.id !== req.user.id) return fail('already_linked');
      setSlack(req.user.id);
      return res.redirect(`/u/${req.user.username}?slack=linked`);
    }
    if (owner) {
      setSlack(owner.id); // refresh name / avatar
      login(res, owner.id);
      return res.redirect('/');
    }
    // New account created from Slack.
    const base =
      identity.name.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 18) || 'hacker';
    let username = base.length >= 3 ? base : `${base}_hc`;
    for (let i = 2; db.prepare('SELECT 1 FROM users WHERE username = ?').get(username); i++) username = `${base}${i}`;
    const userId = tx(db, () => {
      const { lastInsertRowid } = db
        .prepare("INSERT INTO users (username, display_name, password_hash) VALUES (?, ?, '')")
        .run(username, identity.name.slice(0, LIMITS.displayName));
      setSlack(lastInsertRowid);
      return Number(lastInsertRowid);
    });
    login(res, userId);
    res.redirect(`/u/${username}?slack=linked`);
  });

  // ---------------- programs ----------------
  app.get('/api/programs', (_req, res) => {
    const programs = db
      .prepare(
        `SELECT p.slug, p.name, p.color, COUNT(po.id) AS post_count
         FROM programs p LEFT JOIN posts po ON po.program_id = p.id
         AND po.media_type IS NOT NULL GROUP BY p.id ORDER BY (p.slug = 'other'), post_count DESC, p.name`
      )
      .all();
    res.json({ programs });
  });

  // ---------------- posts ----------------
  const POST_SELECT = `
    SELECT po.*, u.username, u.display_name, u.slack_id, u.slack_avatar, u.slack_name,
      pr.slug AS program_slug, pr.name AS program_name, pr.color AS program_color,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id = po.id) AS like_count,
      (SELECT COUNT(*) FROM comments c WHERE c.post_id = po.id) AS comment_count,
      EXISTS(SELECT 1 FROM likes l WHERE l.post_id = po.id AND l.user_id = :me) AS liked
    FROM posts po
    JOIN users u ON u.id = po.user_id
    LEFT JOIN programs pr ON pr.id = po.program_id`;

  const shapePost = (r) => ({
    id: r.id,
    title: r.title,
    caption: r.caption,
    media_url: r.media_path ? `/uploads/${r.media_path}` : null,
    slides: r.slides ? JSON.parse(r.slides).map((f) => `/uploads/${f}`) : [],
    video_url: r.video_url,
    embed_url: r.video_url ? embedSrc(r.video_url) : null,
    thumbnail_url: r.video_url ? thumbnailFor(r.video_url) : null,
    media_type: r.media_type,
    demo_url: r.demo_url,
    repo_url: r.repo_url,
    created_at: r.created_at,
    like_count: r.like_count,
    comment_count: r.comment_count,
    share_count: r.share_count,
    liked: Boolean(r.liked),
    author: {
      username: r.username,
      display_name: r.display_name,
      avatar: r.slack_avatar,
      slack_verified: Boolean(r.slack_id),
      slack_name: r.slack_name,
    },
    program: r.program_slug ? { slug: r.program_slug, name: r.program_name, color: r.program_color } : null,
  });

  const getPost = (id, me) => {
    const row = db.prepare(`${POST_SELECT} WHERE po.id = :id`).get({ id, me: me ?? 0 });
    return row ? shapePost(row) : null;
  };

  app.get('/api/posts', (req, res) => {
    const sort = req.query.sort === 'new' ? 'new' : 'hot';
    const offset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
    const params = { me: req.user?.id ?? 0, limit: PAGE_SIZE + 1, offset };
    // Only video and slideshow posts are shown (hides text-only posts from older versions).
    const where = ['po.media_type IS NOT NULL'];
    if (req.query.program) {
      where.push('pr.slug = :program');
      params.program = String(req.query.program);
    }
    if (req.query.user) {
      where.push('u.username = :user');
      params.user = String(req.query.user);
    }
    const order = {
      new: 'po.created_at DESC, po.id DESC',
      // Engagement decays with age so new projects get a shot.
      hot: `(1.0 + like_count + 2 * comment_count + po.share_count) /
            ((unixepoch() - po.created_at) / 3600.0 + 2) DESC, po.id DESC`,
    }[sort];
    const sql = `SELECT * FROM (${POST_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''})
                 po ORDER BY ${order} LIMIT :limit OFFSET :offset`;
    const rows = db.prepare(sql).all(params);
    const more = rows.length > PAGE_SIZE;
    const posts = rows.slice(0, PAGE_SIZE).map(shapePost);
    res.json({ posts, next_offset: more ? offset + PAGE_SIZE : null });
  });

  app.get('/api/posts/:id', (req, res) => {
    const post = getPost(Number(req.params.id), req.user?.id);
    if (!post) throw new HttpError(404, 'Post not found');
    res.json({ post });
  });

  app.post('/api/posts', requireUser, upload.array('media', MAX_SLIDES), (req, res) => {
    const files = req.files ?? [];
    try {
      const title = cleanText(req.body.title, LIMITS.title, 'Title', { required: true });
      const caption = cleanText(req.body.caption, LIMITS.caption, 'Caption');
      const demoUrl = cleanUrl(req.body.demo_url, 'Demo link');
      let videoUrl = null;
      if (req.body.video_url) {
        const v = parseVideoLink(cleanUrl(req.body.video_url, 'Video link'));
        if (!v) throw bad('Video link must be a YouTube Short/video, Instagram Reel or TikTok');
        if (files.length) throw bad('Upload files or paste a video link, not both');
        videoUrl = v.source;
        if (db.prepare('SELECT 1 FROM posts WHERE video_url = ?').get(videoUrl))
          throw new HttpError(409, 'Someone already posted that video');
      }
      const repoUrl = cleanUrl(req.body.repo_url, 'Repo link');
      const videos = files.filter((f) => f.mimetype.startsWith('video/'));
      if (!files.length && !videoUrl) throw bad('Add a video, a video link, or images for a slideshow');
      if (videos.length && files.length > 1) throw bad('Upload one video, or up to 10 images for a slideshow, not both');
      let programId = null;
      if (req.body.program) {
        const p = db.prepare('SELECT id FROM programs WHERE slug = ?').get(String(req.body.program));
        if (!p) throw bad('Unknown program');
        programId = p.id;
      }
      const mediaType = videoUrl ? 'embed' : videos.length ? 'video' : 'slideshow';
      const slides = mediaType === 'slideshow' ? JSON.stringify(files.map((f) => f.filename)) : null;
      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO posts (user_id, program_id, title, caption, media_path, media_type, video_url, slides, demo_url, repo_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(req.user.id, programId, title, caption, videos[0]?.filename ?? null, mediaType, videoUrl, slides, demoUrl, repoUrl);
      res.status(201).json({ post: getPost(Number(lastInsertRowid), req.user.id) });
    } catch (e) {
      for (const f of files) fs.rm(f.path, { force: true }, () => {});
      throw e;
    }
  });

  app.delete('/api/posts/:id', requireUser, (req, res) => {
    const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(Number(req.params.id));
    if (!post) throw new HttpError(404, 'Post not found');
    if (post.user_id !== req.user.id) throw new HttpError(403, 'That is not your post');
    db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
    for (const f of [post.media_path, ...(post.slides ? JSON.parse(post.slides) : [])])
      if (f) fs.rm(path.join(uploadsDir, f), { force: true }, () => {});
    res.json({ ok: true });
  });

  const requirePost = (req, _res, next) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM posts WHERE id = ?').get(id)) return next(new HttpError(404, 'Post not found'));
    req.postId = id;
    next();
  };

  const likeState = (postId, me) => ({
    liked: Boolean(db.prepare('SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?').get(postId, me)),
    like_count: db.prepare('SELECT COUNT(*) AS n FROM likes WHERE post_id = ?').get(postId).n,
  });

  app.post('/api/posts/:id/like', requireUser, requirePost, (req, res) => {
    db.prepare('INSERT OR IGNORE INTO likes (user_id, post_id) VALUES (?, ?)').run(req.user.id, req.postId);
    res.json(likeState(req.postId, req.user.id));
  });

  app.delete('/api/posts/:id/like', requireUser, requirePost, (req, res) => {
    db.prepare('DELETE FROM likes WHERE user_id = ? AND post_id = ?').run(req.user.id, req.postId);
    res.json(likeState(req.postId, req.user.id));
  });

  app.post('/api/posts/:id/share', requirePost, (req, res) => {
    db.prepare('UPDATE posts SET share_count = share_count + 1 WHERE id = ?').run(req.postId);
    const { share_count } = db.prepare('SELECT share_count FROM posts WHERE id = ?').get(req.postId);
    res.json({ share_count });
  });

  // ---------------- comments ----------------
  const COMMENT_SELECT = `
    SELECT c.id, c.body, c.created_at, c.user_id, u.username, u.display_name, u.slack_avatar, u.slack_id
    FROM comments c JOIN users u ON u.id = c.user_id`;
  const shapeComment = (c) => ({
    id: c.id,
    body: c.body,
    created_at: c.created_at,
    author: {
      username: c.username,
      display_name: c.display_name,
      avatar: c.slack_avatar,
      slack_verified: Boolean(c.slack_id),
    },
  });

  app.get('/api/posts/:id/comments', requirePost, (req, res) => {
    const rows = db.prepare(`${COMMENT_SELECT} WHERE c.post_id = ? ORDER BY c.created_at, c.id`).all(req.postId);
    res.json({ comments: rows.map((c) => ({ ...shapeComment(c), mine: c.user_id === req.user?.id })) });
  });

  app.post('/api/posts/:id/comments', requireUser, requirePost, (req, res) => {
    const body = cleanText(req.body?.body, LIMITS.comment, 'Comment', { required: true });
    const { lastInsertRowid } = db
      .prepare('INSERT INTO comments (post_id, user_id, body) VALUES (?, ?, ?)')
      .run(req.postId, req.user.id, body);
    const c = db.prepare(`${COMMENT_SELECT} WHERE c.id = ?`).get(lastInsertRowid);
    res.status(201).json({ comment: { ...shapeComment(c), mine: true } });
  });

  app.delete('/api/comments/:id', requireUser, (req, res) => {
    const c = db.prepare('SELECT * FROM comments WHERE id = ?').get(Number(req.params.id));
    if (!c) throw new HttpError(404, 'Comment not found');
    const postOwner = db.prepare('SELECT user_id FROM posts WHERE id = ?').get(c.post_id)?.user_id;
    if (c.user_id !== req.user.id && postOwner !== req.user.id)
      throw new HttpError(403, 'You can only delete your own comments');
    db.prepare('DELETE FROM comments WHERE id = ?').run(c.id);
    res.json({ ok: true });
  });

  // ---------------- users ----------------
  app.get('/api/users/:username', (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE username = ?').get(req.params.username);
    if (!u) throw new HttpError(404, 'User not found');
    const stats = db
      .prepare(
        `SELECT COUNT(*) AS posts,
           (SELECT COUNT(*) FROM likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = :id) AS likes
         FROM posts WHERE user_id = :id AND media_type IS NOT NULL`
      )
      .get({ id: u.id });
    res.json({ user: { ...publicUser(u), stats } });
  });

  // ---------------- static + SPA ----------------
  app.use('/uploads', express.static(uploadsDir, { maxAge: '7d', fallthrough: false }));
  app.use(express.static(PUBLIC_DIR, { index: false }));

  const indexHtml = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  const renderIndex = (meta) => {
    const title = meta?.title ? `${meta.title} · HackTok` : 'HackTok — what Hack Clubbers shipped';
    const desc = meta?.description || 'Swipe through projects from Hack Club programs. Like, comment and share what Hack Clubbers ship.';
    let tags = `<title>${escapeHtml(title)}</title>
    <meta property="og:title" content="${escapeHtml(title)}">
    <meta property="og:description" content="${escapeHtml(desc)}">
    <meta name="description" content="${escapeHtml(desc)}">
    <meta property="og:site_name" content="HackTok">`;
    if (meta?.image) tags += `\n    <meta property="og:image" content="${escapeHtml(meta.image)}">`;
    if (meta?.video) tags += `\n    <meta property="og:video" content="${escapeHtml(meta.video)}">`;
    return indexHtml.replace('<!--META-->', tags);
  };

  // Server-render Open Graph tags for post links so they unfurl nicely in Slack.
  app.get('/p/:id', (req, res) => {
    const post = getPost(Number(req.params.id), null);
    const origin = `${req.protocol}://${req.get('host')}`;
    const meta = post && {
      title: post.title,
      description: `${post.program ? `[${post.program.name}] ` : ''}by @${post.author.username}${post.caption ? ` — ${post.caption.slice(0, 200)}` : ''}`,
      image: post.slides[0] ? origin + post.slides[0] : post.thumbnail_url,
      video: post.media_type === 'video' ? origin + post.media_url : null,
    };
    res.type('html').send(renderIndex(meta));
  });
  app.get(['/', '/u/:username', '/program/:slug', '/new', '/login', '/programs'], (_req, res) =>
    res.type('html').send(renderIndex())
  );

  // ---------------- errors ----------------
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      const msg =
        err.code === 'LIMIT_FILE_SIZE' ? 'File is too big (max 60 MB)'
        : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE' ? `A slideshow can have at most ${MAX_SLIDES} images`
        : err.message;
      return res.status(400).json({ error: msg });
    }
    const status = err.status || err.statusCode || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something broke on our end' : err.message });
  });

  return app;
}
