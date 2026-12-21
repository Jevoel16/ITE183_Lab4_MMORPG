<a id="top"></a>

<div align="center">

<img src="docs/images/logo.png" alt="Realms of Etheryn logo: a purple Voidstone over two crossed swords" width="96" />

# Realms of Etheryn

A real-time multiplayer 2D side-scrolling RPG in the browser, with parties, voice chat and arena matches up to 4v4.

![Version](https://img.shields.io/badge/version-1.0.0-blue?style=flat)
![Platform](https://img.shields.io/badge/platform-browser-0078d4?style=flat)
![Node.js](https://img.shields.io/badge/Node.js-22.9%2B-339933?style=flat)
![Socket.IO](https://img.shields.io/badge/Socket.IO-4.8.4-010101?style=flat)

</div>

<p align="center">
  <img src="docs/images/hero.png" width="100%" alt="A mage casting Meteor Strike at goblins in Doomwood Forest" />
</p>

<p align="center">
  <a href="#about">About</a> · <a href="#screenshots">Screenshots</a> · <a href="#features">Features</a> · <a href="#tech-stack">Tech Stack</a> · <a href="#architecture">Architecture</a> · <a href="#getting-started">Getting Started</a> · <a href="#configuration">Configuration</a> · <a href="#usage">Usage</a>
</p>

---

## About

ITE183 Laboratory Activity 4. A real-time multiplayer 2D side-scrolling RPG that runs in the browser. Players sign in with Google or GitHub, pick a class, explore rooms, fight goblins together, take quests, trade at shops, and fight each other in arena matches (1v1 up to 4v4). The hero is saved to the account, so it is still there on the next visit.

## Screenshots

<details>
<summary><b>Screenshots</b></summary>

<table>
  <tr>
    <td width="50%" align="center"><b>Sign in</b><br><a href="docs/images/sign-in.png"><img src="docs/images/sign-in.png" width="100%" alt="Login screen with Google and GitHub buttons"></a></td>
    <td width="50%" align="center"><b>Storybook</b><br><a href="docs/images/storybook.png"><img src="docs/images/storybook.png" width="100%" alt="First storybook page, The Celestial Accord, with a pixel-art dragon"></a></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>Hero creation</b><br><a href="docs/images/hero-creation.png"><img src="docs/images/hero-creation.png" width="100%" alt="Hero creation with a mage preview, colour, skin and hair choices"></a></td>
    <td width="50%" align="center"><b>Etheryn Town</b><br><a href="docs/images/town.png"><img src="docs/images/town.png" width="100%" alt="A mage and her fox next to Seraphel and the fountain in Etheryn Town"></a></td>
  </tr>
  <tr>
    <td width="50%" align="center"><b>Party</b><br><a href="docs/images/party.png"><img src="docs/images/party.png" width="100%" alt="Party panel with two members and the Join voice button"></a></td>
    <td width="50%" align="center"><b>Arena match</b><br><a href="docs/images/arena.png"><img src="docs/images/arena.png" width="100%" alt="A mage and a paladin facing off in The Ashen Arena"></a></td>
  </tr>
</table>

</details>

## Features

- Sign in with Google or GitHub, and your hero is waiting for you next time
- An 8-page pixel-art storybook on the first visit
- Hero creation with four classes, an origin, a trait, an oath and a pet companion
- Five rooms, from Etheryn Market to the Goblin King's throne in the Deeper Forest
- A two-quest chain from Seraphel, plus three shops for weapons, armor and potions
- Parties of up to 4 with voice chat between members
- Arena matches between parties, from 1v1 up to 4v4
- Right-click to move and attack, and click a target to cast a skill. On a phone, tap instead and hold the on-screen arrows to walk
- One command puts the game online through a Cloudflare tunnel, so friends can join from anywhere

## Tech Stack

| Layer | Tools |
|---|---|
| Server | Node.js 26.13.1, Express 4.22.3, Socket.IO 4.8.4 |
| Sign-in | Google and GitHub OAuth 2.0 with `fetch` and `node:crypto` |
| Storage | `data/dev/accounts.json` and `data/prod/accounts.json` |
| Client | HTML, CSS and JavaScript, WebGL2 for the game view, WebRTC for voice |
| Dev | nodemon 3.1.14, `node:test` |
| Sprites | spritegen `.toml` specs rendered to PNG sheets |

## Architecture

```mermaid
flowchart LR
  A[Browser A] -->|page, /api/*, Socket.IO| S[Express + Socket.IO :3000]
  B[Browser B] -->|page, /api/*, Socket.IO| S
  S -->|code exchange, profile| G[Google OAuth]
  S -->|code exchange, profile| GH[GitHub OAuth]
  S --> D[(data/dev or data/prod)]
  A <-->|WebRTC party voice| B
  A -.->|STUN| ST[stun.l.google.com]
  B -.-> ST
```

The server owns combat, rewards, quests, shops and room changes. Clients send their position and actions, and draw what the server broadcasts. Sign-in, routes, Socket.IO events and the file layout are in [docs/architecture.md](docs/architecture.md). The state machines are in [docs/state-machines.md](docs/state-machines.md). How the game view is drawn with WebGL2 is in [docs/rendering.md](docs/rendering.md).

## Getting Started

You need Node.js 22.9 or newer (for `--env-file-if-exists`) and npm. Sign-in with Google or GitHub needs an OAuth app (see [Setting up OAuth](#setting-up-oauth)), and online play needs [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/).

```bash
git clone https://github.com/MirkoLouis/ITE183_Lab4_MMORPG.git
cd ITE183_Lab4_MMORPG
npm install
npm run dev            # http://localhost:3000, no sign-in, restarts on save
```

The game runs in one of three ways. `local` and `online` both use Google / GitHub sign-in and share the same saved heroes:

| | `npm run dev` | `npm run local` | `npm run online` |
|---|---|---|---|
| Who can join | Players on this laptop or your network | Players on this laptop | Anyone with the link |
| Address | `http://localhost:3000` | `http://localhost:3000` | `https://<random>.trycloudflare.com`, new each run |
| Sign-in | None: storybook, hero creation, then the game | Google or GitHub | Google or GitHub |
| Player known by | Hero name (`dev:<name>`, any case) | Provider id (`google:<id>`, `github:<id>`) | Provider id |
| Saved to | `data/dev/accounts.json` | `data/prod/accounts.json` | `data/prod/accounts.json` |
| Needs `.env` | No (`PORT` is read if present) | Yes (keys and `SESSION_SECRET`) | Yes (keys and `SESSION_SECRET`) |
| Restarts on save | Yes (nodemon) | No | No |

`npm run local` and `npm run online` set `BASE_URL` themselves (to `http://localhost:3000` or the tunnel address), so you never edit it when switching between them. `npm run prod` (and `npm start`) use `BASE_URL` from `.env` as it is, for hosting the game on a server with a fixed address.

A hero named Kael in dev and a hero named Kael in local / online are different heroes. In dev, typing a name that already has a saved hero brings that hero back, so anyone who can reach the server can play as anyone. Share a dev link (`npm run online:dev`) only with your group, and use `local` or `online` when sign-in matters.

To test multiplayer in dev, open a second (private) window and make a hero with a different name. With sign-in, use a different account in the second window (for example GitHub in a normal window and Google in a private one). `local`, `online` and `prod` stop at start-up and name the missing setting if `.env` is incomplete.

Saves from before the dev/prod split (`data/accounts.json`) move to `data/prod/accounts.json` on the first start.

### Playing online

`npm run online` opens a Cloudflare quick tunnel to port 3000, prints a `https://…trycloudflare.com` address (copied on Windows) and the two callback URLs, then starts the server with sign-in. Players open that address from any network. The address changes every run, so update your OAuth apps before players sign in (see [On a Cloudflare address](#on-a-cloudflare-address)). Ctrl+C stops the tunnel and the server.

`npm run online:dev` does the same without sign-in, for a quick group session. Anyone with that link can join as any hero name, so share it only with your group and stop it when you're done. On Linux or macOS, use `online:linux` and `online:dev:linux`.

## Configuration

Sign-in settings live in `.env`, copied from [.env.example](.env.example) (`cp .env.example .env`). A provider with no keys is hidden on the login screen. If you change `PORT`, change the callback URLs to match.

<details>
<summary><b>Environment variables</b></summary>

| Variable | What it is |
|---|---|
| `PORT` | Port the server listens on (3000) |
| `BASE_URL` | Address players open, used for the OAuth callbacks and the logout `Origin` check. Only `npm run prod` reads it; `local` and `online` set it themselves |
| `SESSION_SECRET` | Random string of 32 or more characters that signs the session cookie |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth client |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub OAuth app |

</details>

### Setting up OAuth

Create the apps once, put their keys in `.env`, and both `npm run local` and `npm run online` use the same keys. Only the callback URLs change between the two.

**GitHub**

1. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App.
2. Homepage URL `http://localhost:3000`, authorization callback URL `http://localhost:3000/github-callback`.
3. Copy the Client ID into `GITHUB_CLIENT_ID`, generate a client secret and copy it into `GITHUB_CLIENT_SECRET`.

**Google**

1. Google Cloud console → APIs & Services → OAuth consent screen. Pick External, fill in the app name and your email, and keep it in Testing.
2. Under Test users, add the Gmail address of everyone who will play. While the app is in Testing, Google blocks any account not on this list.
3. APIs & Services → Credentials → Create credentials → OAuth client ID → Web application.
4. Under Authorised redirect URIs, add `http://localhost:3000/google-callback`.
5. Copy the client ID and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Then set `SESSION_SECRET` to a random string of 32 or more characters, for example the output of `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

#### On a Cloudflare address

Each `npm run online` gets a new `https://<random>.trycloudflare.com` address, and both providers only send players back to callback URLs they know. After the script prints the address, and before anyone signs in:

1. **GitHub:** open your OAuth app and change the authorization callback URL to the printed `https://<random>.trycloudflare.com/github-callback`, and the homepage URL to the address. A GitHub OAuth app has only one callback URL, so set it back to `http://localhost:3000/github-callback` before you use `npm run local` again.
2. **Google:** open your OAuth client and add the printed `https://<random>.trycloudflare.com/google-callback` as another authorised redirect URI. Keep the localhost one, so both modes work. Google can take a few minutes to apply the change; remove old tunnel URIs now and then.
3. Share the address. Players sign in with GitHub, or with a Google account on the Test users list.

If the provider shows a redirect URI error, or the game says *Couldn't finish signing in with the provider*, the callback URL in the app doesn't match the current tunnel address. Check that it matches what `npm run online` printed, character for character. Players must also open the tunnel address itself, not `localhost`, or the game says *That sign-in took too long*.

## Usage

1. Sign in, read the storybook and make your hero.
2. You start in Etheryn Town. Right-click Seraphel and take *Goblin Trouble*.
3. Walk right to the portal to Doomwood Forest. Right-click goblins to attack, and press Q / W / E / R for skills.
4. Left-click another player to invite them to your party, then press **Join voice**.
5. Left-click a player and choose **Challenge** to fight their party in The Ashen Arena.

On a phone or tablet, tap where you would right-click, hold ◀ ▶ to walk, and open the bag, quests, stats and chat from the buttons on the right.

Classes, rooms, quests, arena rules, voice chat and the full controls table (keyboard and touch) are in [docs/gameplay.md](docs/gameplay.md). How the sprites are made and recoloured is in [docs/sprites.md](docs/sprites.md).

<details>
<summary><b>Project structure</b></summary>

```
ITE183_Lab4_MMORPG/
├── data/      dev/ and prod/ accounts.json, created at run time (not in git)
├── docs/      architecture, gameplay, rendering, sprites, state machines, README images (images/)
├── public/    page, client scripts (js/) and sprite sheets (sprites/)
├── server/    Express + Socket.IO server, sign-in, parties, matches, game data
└── test/      node:test unit tests
```

</details>

<details>
<summary><b>Scripts</b></summary>

| Script | What it does |
|---|---|
| `npm run dev` | Dev mode: no sign-in, players by hero name, `data/dev/`, restarts with nodemon on every save |
| `npm run local` | Google/GitHub sign-in on `http://localhost:3000` (sets `BASE_URL` itself), players by provider id, `data/prod/` |
| `npm run prod` | Same sign-in, but uses `BASE_URL` from `.env` as it is (for a server with a fixed address) |
| `npm start` | Same as `npm run prod` (what hosting platforms run) |
| `npm run online` | Google/GitHub sign-in behind a Cloudflare quick tunnel, `BASE_URL` set to the tunnel address |
| `npm run online:dev` | Dev mode behind a Cloudflare quick tunnel, for group sessions |
| `npm run online:linux`, `online:dev:linux` | The same on Linux and macOS |
| `npm test` | Runs the unit tests |

</details>

<p align="right"><a href="#top">Back to top</a></p>
