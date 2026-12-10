# State machines

## Auth (client)
Owner: `public/js/auth.js` (`authTransition`). The page renders the login screen from the status in `renderAuth()` in `public/index.html`.

| State | Data | Shown |
|---|---|---|
| `checking` | none | "Checking your session…" |
| `signedOut` | `providers`, `notice` | A button per provider, and the sign-in error if there was one (prod) |
| `guest` | none | Dev mode, not signed in yet: `firstScreen` with the browser's story flag, so the storybook once, then hero creation |
| `failed` | `message` | The error and a Try again button |
| `signedIn` | `me` (`user`, `hero`, `storySeen`) | `firstScreen(me)`: the storybook if `storySeen` is false, hero creation if there is no hero, otherwise the game |

| From | Event | To |
|---|---|---|
| `checking` | `session` | `signedIn` |
| `checking` | `noSession` | `signedOut` |
| `checking` | `guest` | `guest` |
| `checking` | `error` | `failed` |
| `failed` | `retry` | `checking` |
| `guest` | `session` | `signedIn` |

`checking` gets `guest` when `/api/me` answers 401 with `mode: 'dev'`. A guest signs in on the page: **Enter Etheryn** posts the hero to `/api/dev-login`, then sends `session`. Any other event leaves the state as it is. OAuth sign-in and signing out both leave the page, so they start again from `checking`.

## Skill aiming (client)
Owner: `public/js/targeting.js` (`aimTransition`). `game.js` keeps it in `state.aim` and changes it only through `_setAim`.

| State | Data | Shown |
|---|---|---|
| `idle` | none | Normal cursor, no ring |
| `aiming` | `skillIndex` | Crosshair cursor, outlined skill slot, range ring, valid targets highlighted |

| From | Event | To |
|---|---|---|
| `idle` | `aim` | `aiming` |
| `aiming` | `aim` (another skill) | `aiming` |
| `aiming` | `aim` (same skill) | `idle` |
| `aiming` | `confirm` | `idle` |
| `aiming` | `cancel` | `idle` |

`confirm` and `cancel` while `idle` are ignored. After `confirm` the cast is the existing `cast` action: walk into range, then `player:skill`.

## Party invite (server)
Owner: `server/party.js` (`inviteTransition`, used by `createPartyBook().respond`). Invites expire after 30 seconds.

| From | Event | To |
|---|---|---|
| `pending` | `accept` | `accepted` (the invitee joins the inviter's party, or a new one) |
| `pending` | `decline` | `declined` |
| `pending` | `expire` | `expired` |

A finished invite never changes again, and the book deletes it once answered.

## Voice chat (client)
Owner: `public/js/voice.js` (`voiceTransition`). `VoiceChat` changes it only through `_set`, and the party panel renders from it.

| State | Data | Shown |
|---|---|---|
| `off` | none | Join voice |
| `requesting` | none | "Asking for mic…", button disabled |
| `connected` | `muted` | Leave voice, Mute / Unmute (V) |
| `denied` | `message` | Join voice, plus why the mic failed |

| From | Event | To |
|---|---|---|
| `off`, `denied` | `join` | `requesting` |
| `requesting` | `granted` | `connected` |
| `requesting` | `denied` | `denied` |
| `requesting`, `connected` | `leave` | `off` |
| `connected` | `mute` | `connected` (muted flips) |

## Arena match (server)
Owner: `server/match.js` (`matchTransition`). `server/index.js` keeps matches in `matches` and changes them only through `matchTransition`, so an event that doesn't fit the current state comes back as the same object and is ignored.

| State | Data | Meaning |
|---|---|---|
| `pending` | `teams`, `expires` | Challenge sent, waiting for the challenged player |
| `countdown` | `teams`, `startsAt`, `origins` | Both sides in the arena, frozen until `startsAt` |
| `fighting` | `teams`, `origins` | Opposite sides can hurt each other |
| `ended` | `winner` (0, 1 or null), `reason` | Players healed and sent back; the match is deleted |

| From | Event | To |
|---|---|---|
| `pending` | `accept` | `countdown` |
| `pending` | `decline`, `expire` | `ended` (no winner) |
| `countdown` | `start` | `fighting` |
| `countdown`, `fighting` | `win` | `ended` |

A side wins (`win`) when `winnerIfOver` finds every member of the other side down or gone: `reason` is `defeat` after a knock-out, or `forfeit` when players left. Tests: `test/match.test.js`.
