// Seeds the database:
//  1. Imports Hack Club videos from YouTube/Instagram/TikTok listed in src/socials.json
//     (embedded, not re-uploaded; safe to run again, duplicates are skipped).
//  2. If there are no uploaded posts yet, adds demo users with slideshow posts (images in seed-assets/).
// Usage: npm run seed   (demo accounts use the password "hacktok123")
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, tx } from './db.js';
import { hashPassword } from './auth.js';
import { parseVideoLink } from './embeds.js';

const db = openDb(path.join(process.env.DATA_DIR || 'data', 'hacktok.db'));
const programId = (slug) => db.prepare('SELECT id FROM programs WHERE slug = ?').get(slug)?.id ?? null;

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const uploadsDir = path.join(process.env.DATA_DIR || 'data', 'uploads');

// ---------- 1. socials ----------
const socials = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'socials.json'), 'utf8'));
let imported = 0;
tx(db, () => {
  // Older versions called this account "lostandfound".
  db.prepare("UPDATE users SET username = 'hackclub_clips', display_name = 'Hack Club Clips' WHERE username = 'lostandfound' AND NOT EXISTS (SELECT 1 FROM users WHERE username = 'hackclub_clips')").run();
  let bot = db.prepare("SELECT id FROM users WHERE username = 'hackclub_clips'").get()?.id;
  if (!bot) {
    bot = Number(
      db
        .prepare("INSERT INTO users (username, display_name, password_hash, bio) VALUES ('hackclub_clips', 'Hack Club Clips', '', ?)")
        .run('Hack Club videos from YouTube, Instagram and TikTok, all in one place. All credit to the original creators: the link button on each post takes you to the original.')
        .lastInsertRowid
    );
  }
  db.prepare("UPDATE users SET bio = ? WHERE id = ?").run('Hack Club videos from YouTube, Instagram and TikTok, all in one place. All credit to the original creators: the link button on each post takes you to the original.', bot);
  socials.forEach((s, i) => {
    const v = parseVideoLink(s.url);
    if (!v) return console.warn(`Skipping unsupported link: ${s.url}`);
    if (db.prepare('SELECT 1 FROM posts WHERE video_url = ?').get(v.source)) return;
    db.prepare(
      `INSERT INTO posts (user_id, program_id, title, caption, media_type, video_url, demo_url, repo_url, created_at)
       VALUES (?, ?, ?, ?, 'embed', ?, ?, ?, unixepoch() - ?)`
    ).run(bot, programId(s.program), s.title, s.caption ?? '', v.source, s.demo_url ?? null, s.repo_url ?? null, i * 3600 + 600);
    imported++;
  });
});
console.log(`Imported ${imported} new video(s) from Hack Club socials (${socials.length} in the list).`);

// ---------- 2. demo users + slideshow posts ----------
if (db.prepare("SELECT COUNT(*) AS n FROM posts WHERE media_type IN ('slideshow', 'video')").get().n > 0) process.exit(0);

const users = [
  ['orpheus', 'Orpheus the Dino', 'Hack Club mascot. I ship things.'],
  ['heidi', 'Heidi', 'Hardware hacker, mostly keyboards.'],
];
// Images live in seed-assets/ and are copied into the uploads folder.
const posts = [
  ['orpheus', 'sprig', 'Dino Run but on Sprig', 'A tiny endless runner for the Sprig console. 8 levels, all hand-drawn.', ['sprig-1', 'sprig-2', 'sprig-3'], 'https://sprig.hackclub.com/gallery', 'https://github.com/hackclub/sprig'],
  ['heidi', 'hackpad', 'My first macropad', 'Designed the PCB in KiCad, 3D printed the case. 9 keys + a knob.', ['pad-1', 'pad-2', 'pad-3'], null, 'https://github.com/hackclub/hackpad'],
  ['orpheus', 'blot', 'Plotter art generator', 'Generative mountains drawn by the Blot plotter.', ['blot-1', 'blot-2'], 'https://blot.hackclub.com', 'https://github.com/hackclub/blot'],
];

fs.mkdirSync(uploadsDir, { recursive: true });
tx(db, () => {
  const ids = {};
  const pw = hashPassword('hacktok123');
  for (const [u, name, bio] of users) {
    ids[u] =
      db.prepare('SELECT id FROM users WHERE username = ?').get(u)?.id ??
      Number(db.prepare('INSERT INTO users (username, display_name, password_hash, bio) VALUES (?, ?, ?, ?)').run(u, name, pw, bio).lastInsertRowid);
  }
  let firstPost;
  posts.forEach(([u, prog, title, caption, images, demo, repo], i) => {
    const slides = images.map((name) => {
      const file = `${crypto.randomBytes(12).toString('hex')}.jpg`;
      fs.copyFileSync(path.join(ROOT, 'seed-assets', `${name}.jpg`), path.join(uploadsDir, file));
      return file;
    });
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO posts (user_id, program_id, title, caption, media_type, slides, demo_url, repo_url, created_at)
         VALUES (?, ?, ?, ?, 'slideshow', ?, ?, ?, unixepoch() - ?)`
      )
      .run(ids[u], programId(prog), title, caption, JSON.stringify(slides), demo, repo, i * 7200);
    firstPost ??= lastInsertRowid;
    for (const other of Object.values(ids).slice(0, i % 3)) {
      db.prepare('INSERT INTO likes (user_id, post_id) VALUES (?, ?)').run(other, lastInsertRowid);
    }
  });
  db.prepare("INSERT INTO comments (post_id, user_id, body) VALUES (?, ?, 'this is so cool!! how long did the art take?')").run(firstPost, ids.heidi);
});
console.log(`Added ${users.length} demo users and ${posts.length} demo slideshow posts. Log in as "orpheus" / "hacktok123".`);
