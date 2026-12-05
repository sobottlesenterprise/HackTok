# HackTok

**TikTok for Hack Club projects.** Swipe through what Hack Clubbers built for Sprig, Arcade, Juice, OnBoard, YSWS and the rest — then like it, comment on it, share it, and open the demo or the repo in one tap.

Built for Hack Club Expedition (theme: *Lost and Found*), track **Forgotten: fix something that's bad right now**.

## The problem

Hack Clubbers ship a huge number of projects, and almost all of them get lost. A project gets posted once in `#ship` or `#scrapbook`, scrolls away in a few hours, and is never seen again. Program galleries are spread across a dozen different sites. There's no single place to *browse* what the community is making.

HackTok puts every project in one feed, built for a short attention span: one project per screen, swipe for the next.

## Features

- **Video and slideshows only.** Every post is either a video (uploaded, or an embedded YouTube Short / Instagram Reel / TikTok) or a slideshow of 1–10 images. Slideshows swipe sideways and auto-advance while on screen.
- **Vertical swipe feed** with video autoplay, double-tap to like, and tap to pause. Two feeds: *For You* (engagement that decays with age, so new projects get a chance) and *New*.
- **Links panel:** the 🔗 button on the side opens a panel with the links the poster added: the program, the project demo and the GitHub repo, plus the original post for embedded videos. Links never take over the screen.
- **YouTube Shorts, Instagram Reels and TikToks** can be posted by pasting the link. They are embedded rather than re-uploaded, so the views and credit stay with the original creator. A player only loads while its post is on screen.
- **Real Hack Club content, no placeholders.** `npm run seed` loads `content/manifest.json` as the `@hackclub_archive` account:
  - 10 YouTube Shorts and videos about Hack Club, Sprig and Hackpad, embedded with their real titles.
  - 27 slideshows of real teen projects from Hack Club's MIT-licensed program repos: 12 Blot plotter-art pieces ([hackclub/blot](https://github.com/hackclub/blot)), 12 Sprig games ([hackclub/sprig](https://github.com/hackclub/sprig)) and 3 Hackpad macropads ([hackclub/hackpad](https://github.com/hackclub/hackpad)). Every post credits its creator, and its link button goes to the original.
- **Likes, comments, shares.** Sharing uses the native share sheet or copies the link. Post links server-render Open Graph tags, so they unfurl properly when pasted into Slack.
- **Programs** page, and a filtered feed for each program.
- **Profiles** showing a grid of your posts, with your bio and stats.
- **Hack Club Slack connection** ("Sign in with Slack", OpenID Connect). You can sign up with Slack, or link Slack to an existing account. Linked users get a `# slack` badge and a "DM on Slack" link. By default only the Hack Club workspace (`T0266FRGM`) is accepted.

## Running it

You need Node.js 22.5 or newer, because the app uses the built-in `node:sqlite`. There is no build step and no native dependencies.

```bash
npm install
```

```bash
npm run seed    # loads the Hack Club content in content/ (safe to re-run)
```

```bash
npm start       # http://localhost:3000
```

```bash
npm test
```

Copy `.env.example` to `.env` to configure it. The settings are the port, the public URL, the data directory and the Slack credentials.

### Adding more content

- **Videos:** add an entry to `"videos"` in `content/manifest.json` with a YouTube, Instagram Reel or TikTok `url`, a `program`, the video's real `title`, and optional `caption`, `demo_url` and `repo_url`. Then run `npm run seed`. You can also post a video link from the app's **+** screen.
- **Projects from program repos:** clone [hackclub/blot](https://github.com/hackclub/blot), [hackclub/sprig](https://github.com/hackclub/sprig) and [hackclub/hackpad](https://github.com/hackclub/hackpad) into one folder. Edit the lists at the top of `scripts/import-content.mjs`, then run `npm run import-content -- <that folder>` followed by `npm run seed`. The script needs ffmpeg.

### Using it on your phone

**Same Wi-Fi (quickest):** run `npm start` on your computer. It prints a line like `on your phone (same Wi-Fi): http://192.168.1.23:3000`. Open that address in your phone's browser. If it doesn't load, your computer's firewall is probably blocking port 3000: allow Node through it. On Windows, click "Allow" when the firewall prompt appears the first time.

**From anywhere, or to show the judges:** expose your local server with a tunnel, then open the `https://…` URL it prints on any device:

```bash
npx cloudflared tunnel --url http://localhost:3000
```

Over https, the share button opens the phone's native share sheet. On plain http it falls back to copying the link.

Add it to your home screen ("Share → Add to Home Screen" on iPhone, "⋮ → Add to Home screen" on Android) and it opens full-screen like an app.

### Setting up Slack linking

1. Create an app at <https://api.slack.com/apps>.
2. Under **OAuth & Permissions**, add the redirect URL `<BASE_URL>/auth/slack/callback`, and add the **user** scopes `openid` and `profile`.
3. Put `SLACK_CLIENT_ID` and `SLACK_CLIENT_SECRET` in `.env`, and set `BASE_URL` to the site's public URL.

Without these, everything else still works and the Slack buttons show as "not set up".

## Stack

- **Backend:** Express 5, `node:sqlite` and multer (for uploads). Sessions are random tokens in an HttpOnly, SameSite=Lax cookie, and passwords are hashed with scrypt.
- **Frontend:** plain JavaScript with no framework or bundler. All user content is inserted as text nodes, never as HTML.
- **Storage:** everything lives under `DATA_DIR`: the `hacktok.db` database and the `uploads/` folder. Back up that folder and you have backed up the whole app.

```
src/
  server.js   entry point (.env loading, listen)
  app.js      routes: auth, Slack OAuth, posts, likes, comments, shares, users, SPA + OG tags
  db.js       schema + seeded program list
  auth.js     password hashing, sessions, cookies
  slack.js    Sign in with Slack (OIDC)
  seed.js     loads content/manifest.json into the database
  embeds.js   YouTube / Instagram / TikTok link parsing and embed URLs
public/       index.html, app.js, styles.css
content/      manifest.json + media/ (WebP images from Hack Club program repos)
scripts/      import-content.mjs: rebuilds content/ from clones of the program repos
test/         API tests (node:test)
```

## Ideas for after the MVP

- Import existing posts from `#ship`, `#scrapbook` and program galleries, so the feed fills itself.
- Pull the list of programs from the Hack Club YSWS database instead of a hard-coded list.
- Follows and notifications, including a Slack DM when someone comments on your post.
- Video transcoding and thumbnails, and object storage instead of the local disk.
- Rate limiting and moderation tools (reporting, admin removal).
