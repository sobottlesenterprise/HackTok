// Builds content/ (images + manifest.json) from real projects in Hack Club's
// MIT-licensed program repos. The seed script (src/seed.js) turns it into posts.
//
// Usage:
//   git clone --depth 1 https://github.com/hackclub/blot    <dir>/blot
//   git clone --depth 1 https://github.com/hackclub/sprig   <dir>/sprig
//   git clone --depth 1 https://github.com/hackclub/hackpad <dir>/hackpad
//   node scripts/import-content.mjs <dir>
// Needs ffmpeg on PATH (images are converted to compressed WebP, max 1080px).

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'content');
const SRC = process.argv[2];
if (!SRC) {
  console.error(
    'Usage: node scripts/import-content.mjs <folder containing blot, sprig, hackpad clones>',
  );
  process.exit(1);
}

// ---------- what to import ----------
// Blot: plotter art. Folder names under art/ in hackclub/blot.
const BLOT = [
  'L-system-reva',
  'fractures-msw',
  'chaosGame-hughWilks',
  'Sunflower-Ofir',
  'LeaflessTree-KarolinaWisniewski',
  'ScifiCityscape-Robert',
  'tidal-flats-leo-mcelroy',
  'KochsEye-AdwayaGupta',
  'mazeGenerator-Xavier',
  '3D-Raycasting-Jaiden',
  'echoesOfLight-jacksonHickey',
  'procedural-fingerprint-jeremy',
];
// Sprig: games. File names (without .js) under games/ in hackclub/sprig.
const SPRIG = [
  'stealth-100',
  'Red-Cube',
  'AlienBlast',
  'Darkening_Descent',
  'Dragon-Rush',
  'Hole-in-Wall',
  'CompactAutomation',
  'generative_maze',
  'sprig_machine',
  'julia',
  'echolocation',
  'IT_COULD_BE',
];
// Hackpad: macropad submissions under website/src/pages/submissions in hackclub/hackpad.
const HACKPAD = [
  {
    dir: 'Orpheuspad',
    title: 'Orpheuspad',
    author: 'Hack Club',
    images: ['cad.png', 'pcb.png', 'schematic.png', 'bongocat.png'],
  },
  {
    dir: 'Cyaopad',
    title: "Cyao's mega macropad",
    author: 'Cyao',
    images: ['cad.png', 'pcb.png', 'schematic.png'],
  },
  {
    dir: 'Wang01',
    title: 'Wang01',
    author: null,
    images: ['wang01_cad.png', 'wang01_pcb.png', 'wang01_sch.png'],
  },
];

// ---------- helpers ----------
const header = (src, key) => src.match(new RegExp(`@${key}:?[ \\t]*(.+)`))?.[1].trim() ?? '';
const cleanAuthor = (a) => a.replace(/\[.*?\]|\(.*?\)/g, '').trim();
const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const gh = (repo, p) =>
  `https://github.com/hackclub/${repo}/tree/main/${p.split('/').map(encodeURIComponent).join('/')}`;

function convert(input, outName, { pixelArt = false, paper = false } = {}) {
  const out = path.join(OUT, 'media', outName);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const scale = `scale='min(1080,iw)':'min(1080,ih)':force_original_aspect_ratio=decrease${pixelArt ? ':flags=neighbor' : ''}`;
  // Plotter art has a transparent background: put it on white "paper".
  const filter = paper
    ? `[0:v]${scale},format=rgba[a];color=white:s=16x16[w];[w][a]scale2ref[w][a];[w][a]overlay=format=auto,format=yuv420p`
    : `${scale}`;
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-i',
    input,
    '-frames:v',
    '1',
    ...(paper ? ['-filter_complex', filter] : ['-vf', filter]),
    '-c:v',
    'libwebp',
    '-quality',
    pixelArt ? '92' : '82',
    out,
  ]);
  return path.posix.join('media', outName);
}

// ---------- build ----------
// Only clear what this script generates: media/posts/ holds hand-added posts.
for (const dir of ['blot', 'sprig', 'hackpad'])
  fs.rmSync(path.join(OUT, 'media', dir), { recursive: true, force: true });
const posts = [];

for (const dir of BLOT) {
  const base = path.join(SRC, 'blot', 'art', dir);
  const src = fs.readFileSync(path.join(base, 'index.js'), 'utf8');
  const shots = fs
    .readdirSync(path.join(base, 'snapshots'))
    .filter((f) => /\.(png|jpe?g)$/i.test(f))
    .sort()
    .slice(0, 4);
  const author = cleanAuthor(header(src, 'author'));
  posts.push({
    type: 'slideshow',
    program: 'blot',
    title: header(src, 'title') || dir,
    author,
    caption: '',
    images: shots.map((f, i) =>
      convert(path.join(base, 'snapshots', f), `blot/${slug(dir)}-${i + 1}.webp`, { paper: true }),
    ),
    repo_url: gh('blot', `art/${dir}`),
    source: { name: 'hackclub/blot', url: gh('blot', `art/${dir}`), license: 'MIT' },
  });
}

for (const name of SPRIG) {
  const base = path.join(SRC, 'sprig', 'games');
  const src = fs.readFileSync(path.join(base, `${name}.js`), 'utf8');
  const img = fs.readdirSync(path.join(base, 'img')).find((f) => path.parse(f).name === name);
  const description = header(src, 'description');
  posts.push({
    type: 'slideshow',
    program: 'sprig',
    title: header(src, 'title') || name,
    author: cleanAuthor(header(src, 'author')),
    caption: description && description !== 'None' ? description : '',
    images: [convert(path.join(base, 'img', img), `sprig/${slug(name)}.webp`, { pixelArt: true })],
    demo_url: `https://sprig.hackclub.com/gallery/${encodeURIComponent(name)}`,
    repo_url: `https://github.com/hackclub/sprig/blob/main/games/${encodeURIComponent(name)}.js`,
    source: {
      name: 'hackclub/sprig',
      url: `https://github.com/hackclub/sprig/blob/main/games/${encodeURIComponent(name)}.js`,
      license: 'MIT',
    },
  });
}

for (const p of HACKPAD) {
  const base = path.join(SRC, 'hackpad', 'website', 'src', 'pages', 'submissions', p.dir);
  const mdx = fs.readdirSync(base).find((f) => f.endsWith('.mdx'));
  // First paragraph of the submission write-up, as written by its author.
  const text =
    fs
      .readFileSync(path.join(base, mdx), 'utf8')
      .split('\n')
      .filter((l) => l.trim() && !/^(import |#|!\[|<|- |\[)/.test(l.trim()))[0] ?? '';
  posts.push({
    type: 'slideshow',
    program: 'hackpad',
    title: p.title,
    author: p.author,
    caption: text.trim(),
    images: p.images.map((f, i) =>
      convert(path.join(base, f), `hackpad/${slug(p.dir)}-${i + 1}.webp`),
    ),
    repo_url: gh('hackpad', `website/src/pages/submissions/${p.dir}`),
    source: {
      name: 'hackclub/hackpad',
      url: gh('hackpad', `website/src/pages/submissions/${p.dir}`),
      license: 'MIT',
    },
  });
}

const manifestPath = path.join(OUT, 'manifest.json');
const existing = fs.existsSync(manifestPath)
  ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  : {};
fs.writeFileSync(manifestPath, JSON.stringify({ ...existing, slideshows: posts }, null, 2) + '\n');
console.log(
  `Wrote ${posts.length} slideshow posts (${posts.reduce((n, p) => n + p.images.length, 0)} images) to content/.`,
);
