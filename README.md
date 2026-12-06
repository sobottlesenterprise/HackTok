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

At <https://auth.hackclub.com>, open **My Info** and tick **Developer mode** (without it the developer page says "You're not authorized to do that"). Then go to <https://auth.hackclub.com/developer/apps>, click **app me up!** and create an app with:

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

It also loads hand-added posts: projects people shared elsewhere, such as on Slack or itch.io. To add one, put its images (WebP) in `content/media/posts/`, then add an entry under `"posts"` in `content/manifest.json` with `title`, `author`, `caption`, `images`, `demo_url` and/or `repo_url`, and `source` (`name`, `url`). Run `pnpm seed` again afterwards. `scripts/import-content.mjs` never touches `"posts"` or `media/posts/`.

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

## Going live

HackTok deploys as **one Cloudflare Worker per environment**. It serves the API (`/api`, `/media`) and the built website from the same address, so the site and API share an origin. There are two environments:

| Environment    | Deploys when                                                 | Address                                     |
| -------------- | ------------------------------------------------------------ | ------------------------------------------- |
| **staging**    | every push to the default branch                             | `https://hacktok-staging.<you>.workers.dev` |
| **production** | you push a version tag (`git tag v0.2.0 && git push --tags`) | `https://hacktok.<you>.workers.dev`         |

`<you>` is your Cloudflare account's workers.dev subdomain. All of this fits Cloudflare's free tier.

### One-time setup

Do these once, in order. Steps 1 to 6 are for staging; repeat 2, 4 and 5 with `production` names and `--env production` for production.

1. **Cloudflare account.** Sign up at <https://dash.cloudflare.com>, then log in from this folder:

   ```powershell
   pnpm --filter @hacktok/api exec wrangler login
   ```

2. **Database and storage.**

   ```powershell
   pnpm --filter @hacktok/api exec wrangler d1 create hacktok-staging
   ```

   ```powershell
   pnpm --filter @hacktok/api exec wrangler r2 bucket create hacktok-media-staging
   ```

3. **Fill in `apps/api/wrangler.jsonc`.** Under `env.staging`, put the `database_id` printed by step 2 in place of `REPLACE_ME`, and replace `REPLACE_ME` in both URLs with your workers.dev subdomain (shown in the Cloudflare dashboard under Workers & Pages). Do the same for the `preview` profile in `apps/app/eas.json`.

4. **A Hack Club Auth app for this environment.** At <https://auth.hackclub.com/developer/apps> (turn on Developer mode under My Info first), create "HackTok (staging)" with:
   - **Redirect URI:** `https://hacktok-staging.<you>.workers.dev/api/auth/callback/hackclub`
   - **Scopes:** `openid profile email slack_id verification_status`

5. **Secrets.** Each command asks for the value; paste it there, never in a file or chat:

   ```powershell
   pnpm --filter @hacktok/api exec wrangler secret put BETTER_AUTH_SECRET --env staging
   ```

   ```powershell
   pnpm --filter @hacktok/api exec wrangler secret put HACKCLUB_CLIENT_ID --env staging
   ```

   ```powershell
   pnpm --filter @hacktok/api exec wrangler secret put HACKCLUB_CLIENT_SECRET --env staging
   ```

   Use a new random `BETTER_AUTH_SECRET` for each environment (not the one in `.dev.vars`).

6. **Automatic deploys.** In the GitHub repo, go to Settings > Secrets and variables > Actions and add `CLOUDFLARE_API_TOKEN` (create one in the Cloudflare dashboard with the "Edit Cloudflare Workers" template, plus D1 edit permission) and `CLOUDFLARE_ACCOUNT_ID`. Until both exist, the Deploy workflow skips itself.

To deploy by hand instead of through GitHub:

```powershell
pnpm --filter @hacktok/app build:web
```

```powershell
pnpm --filter @hacktok/api exec wrangler d1 migrations apply DB --remote --env staging
```

```powershell
pnpm --filter @hacktok/api exec wrangler deploy --env staging
```

### Android test builds (APK)

Builds run on Expo's servers (EAS), so you don't need Android Studio. You need a free Expo account at <https://expo.dev>.

```powershell
cd apps/app; npx eas-cli@latest login
```

```powershell
cd apps/app; npx eas-cli@latest init
```

```powershell
cd apps/app; npx eas-cli@latest build --platform android --profile preview
```

`init` links the app to your Expo account (it adds an `extra.eas.projectId` to `app.json`; commit that). The `preview` build is an APK that talks to **staging**. When it finishes, EAS gives you a link and QR code: testers open it on their Android phone to install. The native app's sign-in needs no extra redirect URI: it goes through the staging API's Hack Club callback, which then hands the session back to the app through its `hacktok://` link.

### Crash reports (Sentry, optional)

Create a free account at <https://sentry.io> with two projects: **Cloudflare Workers** (for the API) and **React Native** (for the app). Each gives you a DSN (an address ending in `.ingest.sentry.io/...`).

- **API:** `pnpm --filter @hacktok/api exec wrangler secret put SENTRY_DSN --env staging` (and `production`).
- **App and website:** add `EXPO_PUBLIC_SENTRY_DSN` to the `env` of both profiles in `apps/app/eas.json`, and as a GitHub Actions secret (the Deploy workflow passes it to the website build).

Without a DSN, nothing is sent. Reports carry no names, emails or IP addresses, and performance tracing is off.

### Before inviting testers

- [ ] Staging loads at its workers.dev address and you can sign in with Hack Club.
- [ ] Make yourself a moderator on staging: `pnpm --filter @hacktok/api exec wrangler d1 execute DB --remote --env staging --command "UPDATE user SET role = 'admin' WHERE username = 'your_username'"`
- [ ] Post a video and a slideshow from the website and from the APK.
- [ ] Report a post from two other accounts and check it reaches **Reported posts**.

`pnpm seed` only fills the local database; staging and production start empty.

## Still to build

- Compressing videos on the phone before upload, so longer clips fit under 50 MB.
- iOS test builds (needs an Apple Developer account, $99 a year).
