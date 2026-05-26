# Deal Tycoon 🃏

A fast, local-multiplayer **property-dealing card game** — play in person with 2–5 people.
The **board** runs on a TV (AirPlay from your Mac); everyone else plays from their **phone**.
It's an original, world-cities-themed take on the mechanics of a well-known card game
(collect property sets, charge rent, steal sets, and say "no" at the worst moment).

---

## Run it (plain steps)

1. Make sure you have **Node.js** installed (https://nodejs.org — the "LTS" button).
2. Open **Terminal**, go into this folder, and run:

   ```
   npm install
   npm start
   ```

3. You'll see two links:
   - **Board:** `http://localhost:3000` — open this on the **Mac**, then **AirPlay/mirror it to the TV**. This shows everyone's tableau, the deck, and the table log.
   - **Phones:** `http://<your-mac-ip>:3000/play` — every player opens this on their **phone** (or scans the QR code on the TV).

4. All devices must be on the **same Wi-Fi**.

**No TV? Play entirely on phones.** You don't need a screen for the table at all. During a game,
each phone has two tabs: **🎮 Play** (your hand + buttons) and **🃏 Table** (the whole board —
everyone's property sets, banks, set counts, the deck, and recent moves). So you can just run
`npm start`, set the Mac aside (the laptop is only the "brain" running the game), and everyone plays
on their iPhones. Tip: in Safari, tap **Share → Add to Home Screen** to get an app icon that opens
full-screen like a real app. The phone auto-jumps to the Play tab whenever it's your move.

**Play from anywhere (no laptop at all).** You can host this online so everyone just opens one web
link on their phones — no same-Wi-Fi requirement, no laptop running. It's a free, one-time setup
(GitHub + Render). See **DEPLOY.md** for step-by-step instructions.

**Playing with AI bots:** on any phone you can tap **🤖 Add a Bot** in the lobby to fill empty
seats (up to 5 total). Bots take their turns automatically — they build toward the three sets
closest to done, target whoever's nearest to winning with rent/Debt/steals, save Deal Breaker for
the most valuable set on the table, defend with Just Say No when it actually matters, and pay debts
without breaking their own sets when they can avoid it. You can play solo against 1–4 bots or mix
humans and bots. Remove a bot with the ✕ next to its seat (lobby only).

**Bot skill (Chill / Sharp):** a toggle in the lobby sets how the bots play. **🔥 Sharp** (the
default) is the full-strength strategist. **😌 Chill** plays a looser, more forgiving game — it
still knows the rules, it just passes up some of the sharp plays. (Note: this game has a lot of luck,
so even the Sharp bots won't win every hand — but over many games they hold a clear edge.)

> **Phones can't connect?** It's almost always the macOS firewall. Go to
> *System Settings → Network → Firewall*, and either turn it off briefly or allow
> incoming connections for **Node**. Corporate/guest Wi-Fi that blocks
> device-to-device traffic can also be the culprit — a home network or hotspot fixes it.

---

## How to play

**Goal:** be the first to collect **3 complete property sets** (each a different color).

**On your turn:**
1. You automatically **draw 2 cards** (or 5 if your hand was empty).
2. You may **play up to 3 cards**, each as one of:
   - **Money** → into your bank (any money card, or an action card banked for its value).
   - **Property** → into a color pile. **Wild** properties can join any of their colors.
   - **Action** → played for its effect (see below).
3. At the end of your turn, if you hold **more than 7 cards**, discard down to 7.

**Cards that make others pay you** (they pay from their bank and/or hand over properties):
- **Rent** — charge everyone (or, with a wild rent card, one player) based on a color you own. Bigger sets = bigger rent.
- **Debt Collector** — one player pays you $5M.
- **It's My Birthday** — every other player pays you $2M.
- **Double Rent** — play it *with* a Rent card to double the charge (costs an extra play).

**Cards that take property:**
- **Sly Deal** — steal a single property that isn't part of a complete set.
- **Forced Deal** — swap one of your properties for one of theirs.
- **Deal Breaker** — steal an entire **complete** set. Brutal.

**Defense:**
- **Just Say No** — cancel an action played against you. The other player can fight back with
  their *own* Just Say No, and so on, until someone runs out or backs down.

**Boosters:**
- **House / Hotel** — add to one of your complete sets to raise its rent (not on Transit or Utility).
- **Pass Go** — draw 2 extra cards.

Paying: when you're charged, tap the bank cards and/or properties you want to hand over until
you've covered the amount (you keep the change-free difference). No money? You give what you can —
even nothing if your table is empty. Properties you receive as payment go straight into your tableau.

---

## The 10 color sets

| Color | Cards to complete | Color | Cards to complete |
|-------|:-:|-------|:-:|
| Brown | 2 | Yellow | 3 |
| Light Blue | 3 | Green | 3 |
| Pink | 3 | Blue | 2 |
| Orange | 3 | Transit | 4 |
| Red | 3 | Utility | 2 |

Cities are real-world places (Tokyo, Lima, Cairo, London…) grouped by color — original theming,
not a copy of any branded board.

---

## Tech notes

- **Node + Express + Socket.IO.** Authoritative game state lives in `deal.js`; the server
  (`server.js`) only relays moves and broadcasts a **per-player redacted** view — your hand is
  never sent to anyone else's device.
- **`public/board.html`** is the TV view; **`public/controller.html`** is the phone controller.
- Reconnects are automatic (your seat is remembered on your phone). If you fully refresh, you'll
  rejoin the same seat as long as the game is still running.
- **When a game ends**, the winner screen shows two choices (on every phone, and on the TV):
  **🔄 Play Again** re-deals a fresh game with the exact same people and bots still seated, and
  **↩ New Table** clears everyone back to the lobby to pick new players. No need to restart the server.

This is an original implementation of common, non-proprietary card-game *mechanics* with its own
name, art direction, and city set. It is not affiliated with or endorsed by any game publisher.

Have fun. Don't trust anyone holding 7 cards. 🎩
