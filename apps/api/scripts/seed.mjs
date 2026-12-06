// Loads the real Hack Club projects in content/ (MIT-licensed, credited) into the LOCAL
// database and R2 bucket that `wrangler dev` uses. Safe to run again: existing posts are skipped.
//
// Usage (from the repo root): pnpm db:migrate && pnpm seed
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPlatformProxy } from 'wrangler';

const API_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT = path.join(API_DIR, '..', '..', 'content');
const manifest = JSON.parse(fs.readFileSync(path.join(CONTENT, 'manifest.json'), 'utf8'));

const ARCHIVE = {
  id: 'hackclub_archive',
  username: 'hackclub_archive',
  name: 'Hack Club Archive',
  email: 'archive@hacktok.invalid',
  bio: "Projects from Hack Club's open-source program galleries (Sprig, Blot, Hackpad). Each post credits the teen who made it and links to the source.",
};

const GALLERIES = [
  {
    program: 'sprig',
    title: 'Sprig games',
    description: 'Tiny tile-based games made by teens for Sprig, the Hack Club handheld console.',
    demoUrl: 'https://sprig.hackclub.com',
    repoUrl: 'https://github.com/hackclub/sprig',
  },
  {
    program: 'blot',
    title: 'Blot art',
    description: 'Generative art written in code and drawn by Blot, the Hack Club pen plotter.',
    demoUrl: 'https://blot.hackclub.com',
    repoUrl: 'https://github.com/hackclub/blot',
  },
  {
    program: 'hackpad',
    title: 'Hackpad builds',
    description: 'Custom macropads designed by teens, from PCB to case.',
    demoUrl: 'https://hackpad.hackclub.com',
    repoUrl: 'https://github.com/hackclub/hackpad',
  },
];

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const { env, dispose } = await getPlatformProxy({
  configPath: path.join(API_DIR, 'wrangler.jsonc'),
});
try {
  const hasTables = await env.DB.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'post'",
  ).first();
  if (!hasTables)
    throw new Error('The local database has no tables yet. Run `pnpm db:migrate` first.');

  await env.DB.prepare(
    `INSERT INTO user (id, name, email, email_verified, username, bio) VALUES (?, ?, ?, 1, ?, ?)
     ON CONFLICT (id) DO UPDATE SET bio = excluded.bio`,
  )
    .bind(ARCHIVE.id, ARCHIVE.name, ARCHIVE.email, ARCHIVE.username, ARCHIVE.bio)
    .run();

  let added = 0;
  // "slideshows" are rebuilt by scripts/import-content.mjs; "posts" are added by hand
  // (projects shared on Slack, itch.io, ...) and that script leaves them alone.
  const fromRepos = manifest.slideshows ?? [];
  const slideshows = [...fromRepos, ...(manifest.posts ?? [])];
  for (const [i, s] of slideshows.entries()) {
    const handAdded = i >= fromRepos.length;
    // Hand-added posts get an id that doesn't include the program, so re-tagging one
    // updates it instead of creating a duplicate.
    const id = handAdded
      ? `seed-post-${slug(`${s.title}-${s.author ?? ''}`)}`
      : `seed-${slug(`${s.program}-${s.title}-${s.author ?? ''}`)}`;
    if (await env.DB.prepare('SELECT 1 FROM post WHERE id = ?').bind(id).first()) {
      if (handAdded)
        await env.DB.prepare('UPDATE post SET program = ? WHERE id = ?')
          .bind(s.program ?? null, id)
          .run();
      continue;
    }

    const keys = [];
    for (const rel of s.images) {
      const key = `seed/${rel.replace(/^media\//, '')}`;
      const bytes = fs.readFileSync(path.join(CONTENT, rel));
      await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: 'image/webp' } });
      keys.push(key);
    }
    const credit = s.author ? `Made by ${s.author}` : null;
    const source = s.source
      ? `From ${s.source.name}${s.source.license ? ` (${s.source.license})` : ''}.`
      : '';
    const caption = [s.caption, source].filter(Boolean).join('\n\n');
    // Spread repo posts over the last few days so the feed has a sensible order;
    // hand-added posts are new.
    const createdAt = handAdded ? Date.now() : Date.now() - i * 3 * 3_600_000;
    await env.DB.prepare(
      `INSERT INTO post (id, author_id, kind, status, title, caption, program, credit, demo_url, repo_url, slide_keys, created_at, updated_at)
       VALUES (?, ?, 'slideshow', 'live', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        ARCHIVE.id,
        s.title.slice(0, 100),
        caption,
        s.program ?? null,
        credit,
        s.demo_url ?? null,
        s.repo_url ?? null,
        JSON.stringify(keys),
        createdAt,
        createdAt,
      )
      .run();
    added++;
  }
  // One demo project per program gallery, so project pages have something to show.
  for (const g of GALLERIES) {
    const id = `seed-project-${g.program}`;
    await env.DB.prepare(
      `INSERT INTO project (id, owner_id, title, description, program, demo_url, repo_url)
       VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING`,
    )
      .bind(id, ARCHIVE.id, g.title, g.description, g.program, g.demoUrl, g.repoUrl)
      .run();
    await env.DB.prepare(
      'UPDATE post SET project_id = ? WHERE author_id = ? AND program = ? AND project_id IS NULL',
    )
      .bind(id, ARCHIVE.id, g.program)
      .run();
  }

  console.log(
    `Seeded ${added} new slideshow post(s) (${slideshows.length} in content/manifest.json) as @${ARCHIVE.username}.`,
  );
  if (manifest.videos?.length) {
    console.log(
      `Skipped ${manifest.videos.length} YouTube links: HackTok only hosts uploaded videos.`,
    );
  }
} finally {
  await dispose();
}
