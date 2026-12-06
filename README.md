# HackTok

**TikTok for Hack Club projects.** Swipe through what Hack Clubbers built for Sprig, Arcade, Juice, OnBoard, YSWS and the rest, then like it, comment on it, share it, and open the demo or the repo in one tap.

Built for Hack Club Expedition (theme: _Lost and Found_), track **Forgotten: fix something that's bad right now**.

## The problem

Hack Clubbers ship a huge number of projects, and almost all of them get lost. A project gets posted once in `#ship` or `#scrapbook`, scrolls away in a few hours, and is never seen again. Program galleries are spread across a dozen different sites. There's no single place to _browse_ what the community is making.

HackTok puts every project in one feed, built for a short attention span: one project per screen, swipe for the next.

## How it's built

One TypeScript codebase for the iOS app, the Android app and the website, plus an API on Cloudflare's free tier.

| Part              | What it uses                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `apps/app`        | Expo (React Native) with expo-router. The same code runs on iOS, Android and the web. TanStack Query for data.           |
| `apps/api`        | Hono on Cloudflare Workers. Better Auth handles **Sign in with Hack Club**. D1 (SQLite) stores data and R2 stores media. |
| `packages/db`     | Drizzle schema and SQL migrations.                                                                                       |
| `packages/shared` | Types, limits, the program list and Zod schemas, used by both the app and the API.                                       |

Anyone with a Hack Club account can sign in and post. The profile shows whether the account is Hack Club verified.

## Setup

You need Node.js 22 or newer and pnpm (`npm install -g pnpm`).

```powershell
pnpm install
```

### 1. Register the app with Hack Club Auth

Create an app at <https://auth.hackclub.com> (developer settings) with:

- **Redirect URI:** `http://localhost:8787/api/auth/callback/hackclub`
- **Scopes:** `openid profile email slack_id verification_status`

### 2. Add your secrets

Copy `apps/api/.dev.vars.example` to `apps/api/.dev.vars` and fill it in. `.dev.vars` is git-ignored: never commit it or paste the client secret anywhere else.

```powershell
Copy-Item apps/api/.dev.vars.example apps/api/.dev.vars
```

`BETTER_AUTH_SECRET` can be any long random string, for example from `node -e "console.log(crypto.randomUUID()+crypto.randomUUID())"`.

### 3. Create the local database and load the seed content

```powershell
pnpm db:migrate
```

```powershell
pnpm seed
```

The seed loads 27 slideshows of real teen projects from Hack Club's MIT-licensed program repos ([blot](https://github.com/hackclub/blot), [sprig](https://github.com/hackclub/sprig), [hackpad](https://github.com/hackclub/hackpad)) as `@hackclub_archive`. Every post credits its maker. It is safe to run again.

### 4. Run it

```powershell
pnpm dev:api
```

```powershell
pnpm dev:app
```

The API runs on <http://localhost:8787>. The Expo dev server prints a QR code for Expo Go; press `w` to open the website at <http://localhost:8081>.

## Checks

```powershell
pnpm lint
```

```powershell
pnpm typecheck
```

```powershell
pnpm test
```

The API tests run inside the real Workers runtime (workerd) with a fresh D1 database, and cover the whole Hack Club sign-in flow against a stubbed auth server. CI runs all three on every push and pull request.

## Layout

```
apps/
  api/          Hono API (src/routes, src/auth.ts), tests, scripts/seed.mjs
  app/          Expo app (src/app = screens, src/components, src/lib)
packages/
  db/           Drizzle schema + migrations
  shared/       types, limits, programs, Zod schemas
content/        seed images from Hack Club program repos
scripts/        import-content.mjs: rebuilds content/ from clones of the program repos
```

## Posting and moderation

- **Posting** (the **+** button): a video (up to 3 minutes, 50 MB) or a slideshow of up to 10 images, with a title, caption, program, demo link, code link and an optional credit. The app creates a pending post, uploads each file through the API to R2 with a progress bar, then publishes. Each person can post 10 times in 24 hours.
- **Cleanup:** a daily cron job deletes posts whose upload never finished, and their files, after 24 hours.
- **Reports:** anyone signed in can report a post from its Links menu. Three reports from different people hide it until a moderator decides.
- **Moderators** (users with `role = 'admin'`) get **Reported posts** on their profile page, where they can hide a post or restore it (which clears its reports). They can also delete any post. To make someone a moderator:

```powershell
pnpm --filter @hacktok/api exec wrangler d1 execute DB --local --command "UPDATE user SET role = 'admin' WHERE username = 'their_username'"
```

## Still to build

- Deploying to Cloudflare and publishing the app builds.
- Compressing videos on the phone before upload, so longer clips fit under 50 MB.
