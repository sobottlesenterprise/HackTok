import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_PROGRAMS = [
  ['hack-club', 'Hack Club', '#ec3750'],
  ['ysws', 'YSWS (You Ship, We Ship)', '#ff8c37'],
  ['arcade', 'Arcade', '#f1c40f'],
  ['high-seas', 'High Seas', '#338eda'],
  ['summer-of-making', 'Summer of Making', '#33d6a6'],
  ['shipwrecked', 'Shipwrecked', '#5bc0de'],
  ['neighborhood', 'Neighborhood', '#a633d6'],
  ['juice', 'Juice', '#ff6f91'],
  ['scrapyard', 'Scrapyard', '#8492a6'],
  ['counterspell', 'Counterspell', '#7b2ff7'],
  ['sprig', 'Sprig', '#2ecc71'],
  ['blot', 'Blot', '#e67e22'],
  ['onboard', 'OnBoard', '#16a085'],
  ['hackpad', 'Hackpad', '#c0392b'],
  ['athena', 'Athena', '#e84393'],
  ['patch', 'Patch', '#00b894'],
  ['expedition', 'Expedition', '#0984e3'],
  ['other', 'Other', '#636e72'],
];

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      slack_id TEXT UNIQUE,
      slack_team_id TEXT,
      slack_name TEXT,
      slack_avatar TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS programs (
      id INTEGER PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#ec3750'
    );

    CREATE TABLE IF NOT EXISTS posts (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      program_id INTEGER REFERENCES programs(id),
      title TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      media_path TEXT,
      media_type TEXT,
      video_url TEXT,
      slides TEXT, -- JSON array of uploaded image filenames, for slideshows
      demo_url TEXT,
      repo_url TEXT,
      share_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS posts_created ON posts(created_at DESC);
    CREATE INDEX IF NOT EXISTS posts_program ON posts(program_id);
    CREATE INDEX IF NOT EXISTS posts_user ON posts(user_id);

    CREATE TABLE IF NOT EXISTS likes (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL DEFAULT (unixepoch()),
      PRIMARY KEY (user_id, post_id)
    );

    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY,
      post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS comments_post ON comments(post_id, created_at);
  `);

  const insertProgram = db.prepare(
    'INSERT OR IGNORE INTO programs (slug, name, color) VALUES (?, ?, ?)'
  );
  for (const p of DEFAULT_PROGRAMS) insertProgram.run(...p);

  // Migrations for databases created before a column existed.
  const cols = db.prepare('PRAGMA table_info(posts)').all().map((c) => c.name);
  if (!cols.includes('video_url')) db.exec('ALTER TABLE posts ADD COLUMN video_url TEXT');
  if (!cols.includes('slides')) db.exec('ALTER TABLE posts ADD COLUMN slides TEXT');
  // Single-image posts from before slideshows existed become one-slide slideshows.
  db.exec(`UPDATE posts SET media_type = 'slideshow', slides = json_array(media_path), media_path = NULL
           WHERE media_type = 'image' AND media_path IS NOT NULL`);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS posts_video_url ON posts(video_url) WHERE video_url IS NOT NULL');

  return db;
}

/** Run fn inside a transaction. */
export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
