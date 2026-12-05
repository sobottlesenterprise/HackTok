import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { slackConfig } from './slack.js';

// Minimal .env loader so there's nothing extra to install.
if (fs.existsSync('.env')) {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const dataDir = process.env.DATA_DIR || 'data';
const db = openDb(path.join(dataDir, 'hacktok.db'));
const slack = slackConfig();
const app = createApp({
  db,
  uploadsDir: path.join(dataDir, 'uploads'),
  slack,
  secureCookies: (process.env.BASE_URL || '').startsWith('https://'),
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`HackTok running on http://localhost:${port}`);
  // Addresses other devices on the same Wi-Fi (e.g. your phone) can use.
  for (const addrs of Object.values(os.networkInterfaces()))
    for (const a of addrs ?? [])
      if (a.family === 'IPv4' && !a.internal) console.log(`  on your phone (same Wi-Fi): http://${a.address}:${port}`);
  if (!slack.enabled) console.log('Slack linking is off: set SLACK_CLIENT_ID and SLACK_CLIENT_SECRET to turn it on.');
});
