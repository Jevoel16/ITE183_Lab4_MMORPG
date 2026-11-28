# Realms of Etheryn: Browser MMORPG

ITE183 Laboratory Activity 4. A real-time multiplayer 2D side-scrolling RPG that runs in the browser. Players sign in with Google or GitHub, pick a class, explore rooms, fight goblins together, take quests, trade at shops, and fight each other in arena matches (1v1 up to 4v4). The hero is saved to the account, so it is still there on the next visit.

## Tech stack
| Layer | Technology |
|---|---|
| Server | Node.js, Express 4 (static files, sign-in routes), Socket.IO 4 (real-time events) |
| Sign-in | Google and GitHub OAuth 2.0 with `fetch` and `node:crypto`, signed session cookie |
| Storage | `data/accounts.json` (accounts and saved heroes) |
| Client | Plain HTML/CSS/JavaScript, HTML5 Canvas rendering, Socket.IO client |
| Dev | nodemon (auto-restart), `node:test` |
| Sprites | spritegen pixel-art specs (`.toml`) rendered to PNG sheets |

The server is **authoritative**: it owns combat, damage, rewards, quests, shops and room transitions. Clients only report their own x position and facing direction, and they render the `game:state` and event updates the server broadcasts.

## Getting started
Requirements: Node.js 22.9 or newer (for `--env-file-if-exists`) and npm.

1. Create at least one OAuth app:
   - **GitHub:** Settings → Developer settings → OAuth Apps → New OAuth App. Homepage `http://localhost:3000`, callback `http://localhost:3000/github-callback`.
   - **Google:** Google Cloud console → APIs & Services → Credentials → Create OAuth client ID (Web application). Authorised redirect URI `http://localhost:3000/google-callback`.
2. Copy `.env.example` to `.env` and fill in the Local block: `BASE_URL`, a random `SESSION_SECRET` of 32 or more characters, and the client ID and secret of each provider you set up. A provider with no keys is hidden on the login screen.
3. Install and run:

```bash
npm install
npm start          # or: npm run dev  (auto-restart with nodemon)
npm test           # unit tests
```

Open http://localhost:3000. The server stops at start-up and names the missing setting if `.env` is incomplete. If you change `PORT`, change `BASE_URL` and the callback URLs to match.

To test multiplayer, open a second window signed in with a different account (for example GitHub in a normal window and Google in a private one). Each account has one hero, so signing in to the same account in a second tab closes the first one.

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

## Storybook
First-time players read an 8-page storybook before hero creation: the Celestial Accord, the Order of Dawn, the Voidstone, the Night of Ash, the Goblin King, the Silent Sky, Etheryn Town and "You Are What Remains". There is no skip on the first read. Finishing the last page calls `POST /api/story-seen`, so the account goes straight to hero creation (or the game) next time. The **Story** button in the game reopens the book, and Esc or the last page returns to the game.

The page text lives in `public/js/story.js`. Each page has a 64x40 pixel illustration in `public/sprites/story/` (a spritegen `.toml` and its `.png`), shown at full width with `image-rendering: pixelated`. Arrow keys turn pages, and focus moves to the page title so screen readers read the new page.

## Hero creation
New heroes are made in three steps, with a live 3x preview that shows the class sprite, colours and companion.

1. **Look:** name (3 to 18 characters), class, colour, skin tone (4) and hair colour (6).
2. **Origin and trait:**

| Origin | Perk |
|---|---|
| Market Orphan | +30 starting gold and 2 extra Health Potions |
| Exiled Knight | +2 DEF and a Dented Helm (+1 DEF, +1 RES) |
| Forest Hermit | +3 MP regen and 2 extra Mana Potions |
| Dawn Acolyte | +20% healing and a Prayer Charm (+2 RES) |

| Trait | Perk |
|---|---|
| Brave | +10% critical hit chance |
| Stalwart | +3 DEF |
| Swift | +15% walk speed |
| Wise | +20 max MP |

3. **Oath and companion:** one of four oath lines (shown when someone inspects you), and a fox, owl or wisp that follows the hero. Companions are cosmetic.

The options live in `server/gameData.js` (`SKIN_TONES`, `HAIR_COLORS`, `ORIGINS`, `TRAITS`, `OATHS`, `COMPANIONS`) and reach the page through `GET /api/hero-options`. `player:join` checks every choice again in `validateHero` (`server/hero.js`) and answers `error:join` with the reason if one is wrong. Lasting perks are applied by `heroPerks` in `server/utils.js`.

## Gameplay
**Classes** (max level 5). Each class has 4 skills on Q / W / E / R:

| Class | Role | Skills |
|---|---|---|
| Warrior | High HP and defence | Shield Bash, Cleave, War Cry, Berserk |
| Mage | Ranged magic damage | Fireball, Chain Lightning, Arcane Surge, Meteor Strike |
| Paladin | Fights and heals | Holy Strike, Consecrate, Divine Heal, Divine Immunity |
| Healer | Keeps the party alive | Mend, Sanctuary, Blessing, Revive |

**World** (left → right):

| Room | Safe | What's there |
|---|---|---|
| Etheryn Market | yes | Shops: Brom (weapons), Hilda (armor), Pip (potions) |
| Etheryn Town | yes | Seraphel (quest giver), portal to Doomwood Forest |
| Doomwood Forest | no | Goblins |
| Deeper Forest | no | Goblins and the Goblin King boss |
| The Ashen Arena | no | Arena matches only; each match gets its own copy |

**Quests** (a chain from Seraphel):
1. *Goblin Trouble*: defeat 3 Goblins.
2. *Crown of Rot*: defeat the Goblin King (unlocked by quest 1).

**Social:** chat, emotes (`/wave`, `/bow`, `/dance`, `/laugh`, `/cry`, `/cheer`), inspecting other players, parties with voice chat, and arena matches between parties.

## Arena matches
Left-click a player and choose **Challenge**, and the hero walks up and sends it. Each side is the player's party, or just the player when they're solo, so a party of 2 against a party of 2 is a 2v2. Both sides must be the same size (up to 4v4), in the same room, standing, and not already in a match. The challenged player answers for their side with Accept / Decline, and a challenge they don't answer expires after 20 seconds.

On accept, the server saves where everyone stood, heals them to full and moves both sides into their own copy of **The Ashen Arena** (`arena:<matchId>`), team one on the left and team two on the right. After a 3-second countdown with no moving or attacking, the fight starts:

- Only the other side can be hurt. Heals, buffs and Revive work on your own side only.
- A player dropped to 0 HP is down until a teammate revives them or the match ends. There's no respawn timer in the arena.
- The match ends when everyone on one side is down or has left (a forfeit).
- Everyone is healed and sent back to where they stood, and each winner gets 25 gold.

The match rules live in `server/match.js`: the state machine, teams, spawn spots and the end check. The arena is a room template in `server/gameData.js`, with no exits or portals, and its sprites are in `public/sprites/world/` (`sky-arena`, `far-arena`, `ground-arena`, `arena-banner`).

## Parties and voice chat
Left-click a player and choose **Invite to party**. They get an Accept / Decline prompt (invites expire after 30 seconds). A party holds up to 4 players and is led by whoever sent the first invite. The leader can remove members, and if the leader leaves, the next member takes over. A party left with one player disbands. Parties live in memory, so signing out or closing the tab leaves the party.

The party panel (top left, in place of the hotkey hints) shows each member's level, HP, room, downed state and mic state, updated every second wherever they are. While you're in a party, area heals and buffs (War Cry, Arcane Surge, Sanctuary, Blessing) land on party members only.

**Join voice** asks for the microphone and connects you to every party member already in voice:

- Each pair of players has a direct WebRTC audio connection (STUN: `stun.l.google.com`). The server only relays offers, answers and ICE candidates (`voice:signal`), and only between two members of the same party who both joined voice.
- As in the Lab 3 Jmeet call, the newcomer sends the offers, and candidates that arrive before the remote description wait in a queue.
- **V** or the Mute button mutes your mic. The others see "muted" next to your name.
- A green ring shows who is talking. It's measured with an `AnalyserNode` on each stream.

Browsers only allow the microphone on `https://` pages or `localhost`, so voice works between windows on one PC at `http://localhost:3000`. Playing across PCs needs the game served over HTTPS (for example through a tunnel like the one in Lab 3), with `BASE_URL` and the OAuth callbacks set to that address.

## Controls
| Input | Action |
|---|---|
| A / D or ← / → | Move |
| Right-click | Walk to the spot, attack a monster or an arena enemy, talk to an NPC, use a portal |
| Left-click a player | Open their menu (challenge / invite to party / inspect) |
| Q / W / E / R | Class skills 1–4. Self and area skills cast at once; targeted skills start aiming |
| Left-click while aiming | Cast on that target (the hero walks into range first) |
| Right-click or Esc while aiming | Put the skill away |
| 1 / 2 | Health / mana potion |
| ` (backtick) | Inventory |
| K / L | Quests / stats panels |
| T | Toggle auto-battle |
| V | Mute / unmute voice chat |
| Enter | Focus chat (Enter again sends) |
| Esc | Leave chat, close panels, cancel the current action |

While a skill is aimed, its slot is outlined, a dashed ring on the ground shows its range, and only valid targets light up on hover. Enemy skills take live monsters or players on the other side of your arena match. Heals take any standing player on your side, yourself included. Revive takes only fallen players. The aim machine and the target check live in `public/js/targeting.js`.

## Project structure
```
ITE183_Lab4_MMORPG/
├── package.json
├── .env.example       Settings template (copy to .env)
├── data/              accounts.json, created at run time (not in git)
├── docs/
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

## Class sprites
Each class (warrior, mage, paladin, healer) is an 18x36 pixel sprite drawn at 3x. A sheet holds three frames in one row: `idle`, `walk-1`, `walk-2`. The walk frames play while a character is moving.

Six palette colours are reserved for choices made at hero creation. `public/js/sprites.js` swaps each base colour for the chosen one and each shade for a 65% darker version of it, then caches the result.

| Base | Shade | Replaced by |
|---|---|---|
| `#ff00ff` | `#b000b0` | Colour |
| `#00ffff` | `#00b0b0` | Skin tone |
| `#ffff00` | `#b0b000` | Hair colour |

To change a sprite, edit its spec and render the sheet again:

```bash
spritegen edit public/sprites/mage.toml        # pixel editor, Ctrl+S saves back to the spec
spritegen check public/sprites/mage.toml
spritegen sheet public/sprites/mage.toml -o public/sprites/mage-sheet.png
```

Keep the size at 18x36 and the feet on the bottom row, or the crown and HP bar positions will be off.

## Other sprites
Monsters, NPCs, companions, projectiles and item icons are spritegen sheets too, listed in `SHEETS` in `public/js/sprites.js` and drawn at 3x with `Sprites.getSprite(key, frame, flash)`. Monsters show the attack frame for 250 ms after they hit and walk while moving or chasing. Basic magic attacks fly as a fireball (Mage), a holy bolt (Healer) or an arcane bolt (anyone else). The Goblin King's Spear Toss uses the spear sprite.

Rooms are sprites as well (`public/sprites/world/`). Each theme (market, town, forest, deep) has a 64x48 sky tile scaled up to the horizon, a 96x32 far layer (mountains or a tree line) drawn at 4x with 0.25 parallax, and a 16x16 ground tile drawn at 2x. Props are drawn at 3x with their feet on the ground line: town hall, fountain, torches, lantern strings, market stalls, dead trees, skulls, the throne, portals and exit signposts. Fog and torch light stay as canvas gradients on top. Sign text is drawn by the canvas onto the blank boards in the sprites.

Item icons live at `public/sprites/items/<item id>.toml` and `-sheet.png`, so a new item in `server/gameData.js` needs an icon with the same id. A test checks that every item and sheet has its PNG and `.toml`.

## Socket.IO events
The socket only connects after sign-in; the server refuses a handshake without a valid session cookie.

**Client → server:** `player:join`, `player:move`, `player:skill`, `player:emote`, `player:inspect`, `player:respawn`, `combat:attack`, `room:change`, `chat:send`, `inventory:use`, `inventory:equip`, `shop:buy`, `quest:accept`, `quest:complete`, `match:challenge`, `match:accept`, `match:decline`, `party:invite`, `party:accept`, `party:decline`, `party:leave`, `party:kick`, `voice:join`, `voice:leave`, `voice:mute`, `voice:signal`

**Server → client** (main ones): `game:state`, `player:joined` / `player:left` / `player:moved`, `combat:damage`, `monster:died` / `monster:respawned` / `monsters:moved`, `player:levelup`, `player:xpGold`, `quest:accepted` / `quest:completed`, `shop:bought`, `inventory:updated`, `match:challenged` / `match:sent` / `match:declined` / `match:started` / `match:ended`, `boss:defeated`, `party:updated` / `party:invited` / `party:inviteSent` / `party:declined`, `voice:peers` / `voice:joined` / `voice:left` / `voice:signal`, `chat:message` / `chat:system`, and `error:*` for rejected actions (`error:join` when a new hero fails a check).

The full list is in the header comment of `public/js/network.js`.

## Contributing (group members)
1. Fork `MirkoLouis/ITE183_Lab4_MMORPG` on GitHub and clone your fork. Add the group repo as a second remote:

   ```bash
   git remote add upstream https://github.com/MirkoLouis/ITE183_Lab4_MMORPG.git
   ```

2. Before each change, bring `main` up to date and branch from it:

   ```bash
   git switch main
   git pull upstream main
   git switch -c <type>/<short-description>   # e.g. feat/new-room, fix/arena-countdown
   ```

3. Game content (items, rooms, quests, monsters) belongs in `server/gameData.js`, and new network events go through `public/js/network.js`.
4. Run `npm test`, then try it locally with two browser windows to check multiplayer behaviour.
5. Push the branch to your fork and open a pull request into `MirkoLouis/ITE183_Lab4_MMORPG` `main` that says what changed and how you tested it.
