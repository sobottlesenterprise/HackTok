// Seeds the database:
//  1. Imports Hack Club videos from YouTube/Instagram/TikTok listed in src/socials.json
//     (embedded, not re-uploaded; safe to run again, duplicates are skipped).
//  2. If the database has no other posts, adds a few demo users and text posts.
// Usage: npm run seed   (demo accounts use the password "hacktok123")
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, tx } from './db.js';
import { hashPassword } from './auth.js';
import { parseVideoLink } from './embeds.js';

const db = openDb(path.join(process.env.DATA_DIR || 'data', 'hacktok.db'));
const programId = (slug) => db.prepare('SELECT id FROM programs WHERE slug = ?').get(slug)?.id ?? null;

// ---------- 1. socials ----------
const socials = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'socials.json'), 'utf8'));
let imported = 0;
tx(db, () => {
  let bot = db.prepare("SELECT id FROM users WHERE username = 'lostandfound'").get()?.id;
  if (!bot) {
    bot = Number(
      db
        .prepare("INSERT INTO users (username, display_name, password_hash, bio) VALUES ('lostandfound', 'Lost & Found', '', ?)")
        .run('I find Hack Club videos on YouTube, Instagram and TikTok so they do not get lost. All credit to the original creators: tap "Watch on…" to visit them.')
        .lastInsertRowid
    );
  }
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

// ---------- 2. demo users + posts ----------
if (db.prepare('SELECT COUNT(*) AS n FROM posts WHERE video_url IS NULL').get().n > 0) process.exit(0);

const users = [
  ['orpheus', 'Orpheus the Dino', 'Hack Club mascot. I ship things.'],
  ['heidi', 'Heidi', 'Hardware hacker, mostly keyboards.'],
  ['zach', 'Zach', 'Making games for Juice and Sprig.'],
];
const posts = [
  ['orpheus', 'sprig', 'Dino Run but on Sprig', 'A tiny endless runner for the Sprig console. 8 levels, all hand-drawn.', 'https://sprig.hackclub.com/gallery', 'https://github.com/hackclub/sprig'],
  ['heidi', 'hackpad', 'My first macropad', 'Designed the PCB in KiCad, 3D printed the case. 9 keys + a knob.', null, 'https://github.com/hackclub/hackpad'],
  ['zach', 'juice', 'Cozy fishing game', 'Built in Godot over 100 hours for Juice. You fish in a lake that remembers you.', 'https://example.com', null],
  ['orpheus', 'blot', 'Plotter art generator', 'Generative mountains drawn by the Blot plotter.', 'https://blot.hackclub.com', 'https://github.com/hackclub/blot'],
  ['heidi', 'onboard', 'Custom USB-C power board', 'Got my first PCB fabricated through OnBoard!', null, 'https://github.com/hackclub/onboard'],
  ['zach', 'arcade', 'Terminal chess', 'Play chess against a friend over SSH.', null, 'https://github.com/hackclub/arcade'],
];

tx(db, () => {
  const ids = {};
  const pw = hashPassword('hacktok123');
  for (const [u, name, bio] of users) {
    ids[u] =
      db.prepare('SELECT id FROM users WHERE username = ?').get(u)?.id ??
      Number(db.prepare('INSERT INTO users (username, display_name, password_hash, bio) VALUES (?, ?, ?, ?)').run(u, name, pw, bio).lastInsertRowid);
  }
  let firstPost;
  posts.forEach(([u, prog, title, caption, demo, repo], i) => {
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO posts (user_id, program_id, title, caption, demo_url, repo_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, unixepoch() - ?)`
      )
      .run(ids[u], programId(prog), title, caption, demo, repo, i * 7200);
    firstPost ??= lastInsertRowid;
    for (const other of Object.values(ids).slice(0, i % 3)) {
      db.prepare('INSERT INTO likes (user_id, post_id) VALUES (?, ?)').run(other, lastInsertRowid);
    }
  });
  db.prepare("INSERT INTO comments (post_id, user_id, body) VALUES (?, ?, 'this is so cool!! how long did the art take?')").run(firstPost, ids.heidi);
});
console.log(`Added ${users.length} demo users and ${posts.length} demo posts. Log in as "orpheus" / "hacktok123".`);
