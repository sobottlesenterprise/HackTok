# HackTok

**TikTok for Hack Club projects.** Swipe through what Hack Clubbers built for Sprig, Arcade, Juice, OnBoard, YSWS and the rest — then like it, comment on it, share it, and open the demo or the repo in one tap.

Built for Hack Club Expedition (theme: *Lost and Found*), track **Forgotten: fix something that's bad right now**.

## The problem

Hack Clubbers ship a huge number of projects, and almost all of them get lost. A project gets posted once in `#ship` or `#scrapbook`, scrolls away in a few hours, and is never seen again. Program galleries are spread across a dozen different sites. There's no single place to *browse* what the community is making.

HackTok puts every project in one feed, built for a short attention span: one project per screen, swipe for the next.

## Features

- **Vertical swipe feed** with video autoplay, double-tap to like, and tap to pause.
- **Three feeds:** *For You* (engagement that decays with age, so new projects get a chance), *New*, and **Lost & Found**: the projects with the least attention, so forgotten work gets found.
- **Posts** take a video or image, a title, a caption, a **program** tag, a **demo link** and a **repo link**. A post with only links becomes a bold text card.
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
npm run seed    # optional: demo users + posts (log in as orpheus / hacktok123)
```

```bash
npm start       # http://localhost:3000
```

```bash
npm test
```

Copy `.env.example` to `.env` to configure it. The settings are the port, the public URL, the data directory and the Slack credentials.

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
  seed.js     demo data
public/       index.html, app.js, styles.css
test/         API tests (node:test)
```

## Ideas for after the MVP

- Import existing posts from `#ship`, `#scrapbook` and program galleries, so the "lost" archive fills itself.
- Pull the list of programs from the Hack Club YSWS database instead of a hard-coded list.
- Follows and notifications, including a Slack DM when someone comments on your post.
- Video transcoding and thumbnails, and object storage instead of the local disk.
- Rate limiting and moderation tools (reporting, admin removal).
