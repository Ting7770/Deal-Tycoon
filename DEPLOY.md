# Play from anywhere — host Deal Tycoon online (no laptop) 🌍

This is a **one-time setup**. After it, you get a permanent web link. Everyone just opens that
link on their iPhone — from any Wi-Fi or cellular, in the same room or different cities — and
plays. No laptop, no "same Wi-Fi," no terminal needed during games.

You'll use two free services: **GitHub** (to hold the code) and **Render** (to run it).
No credit card required for either.

> Why these? The game runs a small always-on server with live (WebSocket) connections, so it needs
> a host that keeps a real Node process running. Render's free tier does that and supports
> WebSockets. (Serverless hosts like Vercel/Netlify do **not** work for this kind of live game.)

---

## Step 1 — Put the code on GitHub (no git, all in the browser)

1. Make a free account at **github.com**.
2. Click **New** (new repository). Name it `deal-tycoon`, leave it Public or Private, click
   **Create repository**.
3. On the new repo page, click **“uploading an existing file”** (a link in the quick-setup text).
4. **Unzip** the `deal-tycoon` download on your computer, then **drag all of its contents** into
   the upload box: `server.js`, `deal.js`, `bot.js`, `package.json`, `package-lock.json`,
   `render.yaml`, `.gitignore`, `README.md`, `DEPLOY.md`, **and the `public` folder**.
   - ⚠️ Do **not** upload a `node_modules` folder (the download doesn't include one — that's
     correct; Render installs it for you).
5. Click **Commit changes**.

## Step 2 — Deploy on Render

1. Go to **render.com** and sign up (signing in **with GitHub** is easiest — one click).
2. Click **New +** → **Web Service**.
3. Connect your GitHub and pick the **deal-tycoon** repo → **Connect**.
4. Render auto-detects Node. Confirm these settings (they're usually pre-filled):
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** **Free**
5. Click **Create Web Service** and wait ~2–4 minutes for it to build and go live.

When it finishes, Render shows your app's URL near the top, like:
`https://deal-tycoon-xxxx.onrender.com`

## Step 3 — Play 🎉

Share this link with everyone (text it to the group):

```
https://deal-tycoon-xxxx.onrender.com/play
```

Each person opens it on their iPhone, types a name, taps **Take a Seat** (and **🤖 Add a Bot** to
fill seats if you like), then plays. Use the **🃏 Table** tab to see the whole board — no shared
screen needed. Tip: **Share → Add to Home Screen** in Safari gives it an app icon.

*(The bare URL `https://deal-tycoon-xxxx.onrender.com` shows a join screen with a QR code, if you'd
ever like one on a screen — totally optional.)*

---

## Recommended: lock in the link

The app figures out its own public address automatically, but you can make it bulletproof:

1. In Render, open your service → **Environment** → **Add Environment Variable**.
2. Key `PUBLIC_URL`, Value your Render URL (e.g. `https://deal-tycoon-xxxx.onrender.com`).
3. Save — Render redeploys. The join link/QR will now always use that exact address.

## Good to know

- **First open may be slow.** On the free tier the app "sleeps" after **15 minutes** with nobody
  on it. The next person to open the link waits about **1 minute** while it wakes up (Render shows a
  loading page). Once a game is going, the live connection keeps it awake.
- **Free usage** is 750 hours/month — plenty for game nights.
- **Anyone with the link can join.** That's fine for friends; just don't post the link publicly if
  you want your table private.
- **To update the game later,** edit/replace the files in your GitHub repo — Render redeploys
  automatically within a minute or two.

## Other hosts (optional)

Render is the easiest no-terminal path. If you prefer, **Fly.io** and **Koyeb** also run persistent
Node + WebSockets well (both need their command-line tool). Avoid **Vercel** and **Netlify** for
this game — they're serverless and can't hold the live game connection.
