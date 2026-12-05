// Seeds the database with real Hack Club content listed in content/manifest.json:
//  - "videos": YouTube Shorts / Instagram Reels / TikToks, embedded (not re-hosted).
//  - "slideshows": project images from Hack Club's MIT-licensed program repos
//    (built by scripts/import-content.mjs), copied into the uploads folder.
// Posts come from the @hackclub_archive account, and each credits its creator.
// Safe to run again: anything already imported is skipped.
// Usage: npm run seed
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, tx } from './db.js';
import { parseVideoLink } from './embeds.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = process.env.DATA_DIR || 'data';
const uploadsDir = path.join(dataDir, 'uploads');
const db = openDb(path.join(dataDir, 'hacktok.db'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'content', 'manifest.json'), 'utf8'));
const programId = (slug) => db.prepare('SELECT id FROM programs WHERE slug = ?').get(slug)?.id ?? null;

const BIO =
  'Projects and videos from Hack Club programs and socials, all in one place. ' +
  'Every post credits its creator, and the link button takes you to the original.';

fs.mkdirSync(uploadsDir, { recursive: true });

tx(db, () => {
  // ---------- clean up content from older versions of this seed ----------
  // Demo accounts with made-up posts (only if they still have the demo bios).
  const demo = db
    .prepare(
      `SELECT id FROM users WHERE (username, bio) IN (VALUES
         ('orpheus', 'Hack Club mascot. I ship things.'),
         ('heidi', 'Hardware hacker, mostly keyboards.'),
         ('zach', 'Making games for Juice and Sprig.'))`
    )
    .all();
  for (const { id } of demo) {
    for (const p of db.prepare('SELECT media_path, slides FROM posts WHERE user_id = ?').all(id))
      for (const f of [p.media_path, ...(p.slides ? JSON.parse(p.slides) : [])])
        if (f) fs.rmSync(path.join(uploadsDir, f), { force: true });
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
  }
  if (demo.length) console.log(`Removed ${demo.length} demo account(s) and their posts.`);
  // The importer account used to be called lostandfound, then hackclub_clips.
  if (!db.prepare("SELECT 1 FROM users WHERE username = 'hackclub_archive'").get())
    db.prepare("UPDATE users SET username = 'hackclub_archive' WHERE username IN ('lostandfound', 'hackclub_clips')").run();

  let bot = db.prepare("SELECT id FROM users WHERE username = 'hackclub_archive'").get()?.id;
  if (!bot)
    bot = Number(
      db.prepare("INSERT INTO users (username, display_name, password_hash) VALUES ('hackclub_archive', '', '')").run()
        .lastInsertRowid
    );
  db.prepare("UPDATE users SET display_name = 'Hack Club Archive', bio = ? WHERE id = ?").run(BIO, bot);

  // ---------- videos ----------
  let added = 0;
  manifest.videos.forEach((v, i) => {
    const link = parseVideoLink(v.url);
    if (!link) return console.warn(`Skipping unsupported video link: ${v.url}`);
    const existing = db.prepare('SELECT id FROM posts WHERE video_url = ?').get(link.source);
    if (existing) {
      // Keep titles/captions in sync with the manifest (older seeds used made-up ones).
      if (db.prepare('SELECT user_id FROM posts WHERE id = ?').get(existing.id).user_id === bot)
        db.prepare('UPDATE posts SET title = ?, caption = ? WHERE id = ?').run(v.title, v.caption ?? '', existing.id);
      return;
    }
    db.prepare(
      `INSERT INTO posts (user_id, program_id, title, caption, media_type, video_url, demo_url, repo_url, created_at)
       VALUES (?, ?, ?, ?, 'embed', ?, ?, ?, unixepoch() - ?)`
    ).run(bot, programId(v.program), v.title, v.caption ?? '', link.source, v.demo_url ?? null, v.repo_url ?? null, i * 5400 + 600);
    added++;
  });

  // ---------- slideshows from program repos ----------
  manifest.slideshows.forEach((s, i) => {
    if (db.prepare('SELECT 1 FROM posts WHERE user_id = ? AND repo_url = ?').get(bot, s.repo_url)) return;
    const slides = s.images.map((rel) => {
      const file = `${crypto.randomBytes(12).toString('hex')}${path.extname(rel)}`;
      fs.copyFileSync(path.join(ROOT, 'content', rel), path.join(uploadsDir, file));
      return file;
    });
    const credit = `${s.author ? `by ${s.author} · ` : ''}from ${s.source.name} (${s.source.license} license)`;
    db.prepare(
      `INSERT INTO posts (user_id, program_id, title, caption, media_type, slides, demo_url, repo_url, created_at)
       VALUES (?, ?, ?, ?, 'slideshow', ?, ?, ?, unixepoch() - ?)`
    ).run(bot, programId(s.program), s.title, s.caption ? `${s.caption}\n\n${credit}` : credit,
      JSON.stringify(slides), s.demo_url ?? null, s.repo_url, i * 3700 + 1200);
    added++;
  });
  console.log(`Imported ${added} new post(s) (${manifest.videos.length} videos and ${manifest.slideshows.length} slideshows in content/manifest.json).`);
});
