// Fills an empty database with a few demo users and posts so the feed isn't blank.
// Usage: npm run seed   (demo accounts use the password "hacktok123")
import path from 'node:path';
import { openDb, tx } from './db.js';
import { hashPassword } from './auth.js';

const db = openDb(path.join(process.env.DATA_DIR || 'data', 'hacktok.db'));
if (db.prepare('SELECT COUNT(*) AS n FROM posts').get().n > 0) {
  console.log('Database already has posts, not seeding.');
  process.exit(0);
}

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
    ids[u] = Number(
      db.prepare('INSERT INTO users (username, display_name, password_hash, bio) VALUES (?, ?, ?, ?)').run(u, name, pw, bio).lastInsertRowid
    );
  }
  posts.forEach(([u, prog, title, caption, demo, repo], i) => {
    const programId = db.prepare('SELECT id FROM programs WHERE slug = ?').get(prog).id;
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO posts (user_id, program_id, title, caption, demo_url, repo_url, created_at)
         VALUES (?, ?, ?, ?, ?, ?, unixepoch() - ?)`
      )
      .run(ids[u], programId, title, caption, demo, repo, i * 7200);
    for (const other of Object.values(ids).slice(0, i % 3)) {
      db.prepare('INSERT INTO likes (user_id, post_id) VALUES (?, ?)').run(other, lastInsertRowid);
    }
  });
  db.prepare("INSERT INTO comments (post_id, user_id, body) VALUES (1, ?, 'this is so cool!! how long did the art take?')").run(ids.heidi);
});
console.log(`Seeded ${users.length} users and ${posts.length} posts. Log in as "orpheus" / "hacktok123".`);
