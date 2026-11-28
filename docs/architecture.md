# Architecture

The server is **authoritative**: it owns combat, damage, rewards, quests, shops and room transitions. Clients only report their own x position and facing direction, and they render the `game:state` and event updates the server broadcasts.

## Sign-in
The flow is the same as the Lab 3 Jmeet server, ported to Express (`server/auth.js`):

1. The page asks `GET /api/me`. Without a valid session it gets 401 and shows the login screen with a button for each provider in `.env`.
2. **Continue with Google / GitHub** goes to `/login/google` or `/login/github`, which stores a one-use `state` (10 minutes) and redirects to the provider.
3. The provider sends the player back to `/google-callback` or `/github-callback`. The server checks the `state`, swaps the `code` for a token, reads the profile and signs an `etheryn_session` cookie (`HttpOnly; SameSite=Lax`, plus `Secure` on https, one hour).
4. A new account reads the storybook, then makes a hero. A returning one goes straight into the game with its saved hero.

The client secret and the provider's token never reach the browser. Socket.IO connections without a valid cookie are refused. `POST /logout` only accepts requests whose `Origin` is `BASE_URL`, and it also closes that account's game socket. If sign-in fails, the provider sends the player back to `/?signin=<reason>` and the login screen explains it.

Heroes (name, class, colour, level, XP, gold, gear, inventory and quests) are saved on disconnect and every 30 seconds to `data/accounts.json`. The file is written to a temp file and renamed, so a crash mid-save keeps the old copy. `data/` is ignored by git.

| Method | Path | Response |
|---|---|---|
| GET | `/api/providers` | `["google","github"]`, the providers set up in `.env` |
| GET | `/login/google`, `/login/github` | 302 to the provider |
| GET | `/google-callback`, `/github-callback` | Session cookie and 302 to `/`, or 302 to `/?signin=expired\|denied\|failed\|unavailable` |
| GET | `/api/me` | `{ user, hero, storySeen }`, or 401 |
| POST | `/api/story-seen` | Marks the storybook as read for this account, or 401 |
| POST | `/logout` | 200, or 403 for a foreign `Origin` |

## Socket.IO events
The socket only connects after sign-in; the server refuses a handshake without a valid session cookie.

**Client → server:** `player:join`, `player:move`, `player:skill`, `player:emote`, `player:inspect`, `player:respawn`, `combat:attack`, `room:change`, `chat:send`, `inventory:use`, `inventory:equip`, `shop:buy`, `quest:accept`, `quest:complete`, `match:challenge`, `match:accept`, `match:decline`, `party:invite`, `party:accept`, `party:decline`, `party:leave`, `party:kick`, `voice:join`, `voice:leave`, `voice:mute`, `voice:signal`

**Server → client** (main ones): `game:state`, `player:joined` / `player:left` / `player:moved`, `combat:damage`, `monster:died` / `monster:respawned` / `monsters:moved`, `player:levelup`, `player:xpGold`, `quest:accepted` / `quest:completed`, `shop:bought`, `inventory:updated`, `match:challenged` / `match:sent` / `match:declined` / `match:started` / `match:ended`, `boss:defeated`, `party:updated` / `party:invited` / `party:inviteSent` / `party:declined`, `voice:peers` / `voice:joined` / `voice:left` / `voice:signal`, `chat:message` / `chat:system`, and `error:*` for rejected actions (`error:join` when a new hero fails a check).

The full list is in the header comment of `public/js/network.js`.

## Project structure
```
ITE183_Lab4_MMORPG/
├── package.json
├── .env.example       Settings template (copy to .env)
├── data/              accounts.json, created at run time (not in git)
├── docs/
│   ├── architecture.md
│   ├── gameplay.md
│   ├── sprites.md
│   └── state-machines.md
├── test/              node:test unit tests
├── server/
│   ├── index.js       Express + Socket.IO server; all game logic and event handlers
│   ├── auth.js        OAuth routes, session cookie, /api/me and /logout
│   ├── accounts.js    JSON account store (data/accounts.json)
│   ├── config.js      Reads and checks the .env settings at start-up
│   ├── hero.js        Checks a new hero and gives its origin gifts
│   ├── party.js       Parties, party invites and the voice relay check
│   ├── match.js       Arena match state machine, teams and spawn spots
│   ├── gameData.js    Static data: ITEMS, CLASSES, SKILLS, QUESTS, ROOMS, MONSTER_TEMPLATES, spawns
│   └── utils.js       Shared helpers
└── public/
    ├── index.html     Page, HUD markup and styles
    ├── js/
    │   ├── auth.js      Sign-in check and the first screen to show
    │   ├── story.js     Storybook pages and page turning
    │   ├── game.js      Game loop, keyboard/mouse input, right-click move, auto-attack
    │   ├── network.js   Socket.IO client wrapper (all emit/on in one place)
    │   ├── sprites.js   Loads the class sprite sheets and recolours them per player
    │   ├── renderer.js  Canvas drawing
    │   ├── ui.js        Panels, modals (NPC dialogue, shop, inspect), chat
    │   ├── audio.js     Sound effects
    │   ├── targeting.js Click-to-cast aim machine and target checks
    │   └── voice.js     Party voice chat over WebRTC
    └── sprites/
        ├── story/             storybook illustrations (.toml + .png)
        ├── companions/        fox, owl and wisp (12x10, two frames)
        ├── monsters/          goblin (16x22) and Goblin King (32x46): idle, walk-1, walk-2, attack
        ├── npcs/              Seraphel, Brom, Hilda, Pip (18x28, two idle frames)
        ├── projectiles/       fireball, holy-bolt, arcane-bolt (9x9), spear (24x5)
        ├── items/             one 16x16 icon per item id
        ├── world/             skies, parallax layers, ground tiles and props per room theme
        ├── <class>.toml       spritegen spec (the source to edit)
        └── <class>-sheet.png  rendered sheet the game loads
```
