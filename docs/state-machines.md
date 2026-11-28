# State machines

## Auth (client)
Owner: `public/js/auth.js` (`authTransition`). The page renders the login screen from the status in `renderAuth()` in `public/index.html`.

| State | Data | Shown |
|---|---|---|
| `checking` | none | "Checking your session…" |
| `signedOut` | `providers`, `notice` | A button per provider, and the sign-in error if there was one |
| `failed` | `message` | The error and a Try again button |
| `signedIn` | `me` (`user`, `hero`, `storySeen`) | `firstScreen(me)`: the storybook if `storySeen` is false, hero creation if there is no hero, otherwise the game |

| From | Event | To |
|---|---|---|
| `checking` | `session` | `signedIn` |
| `checking` | `noSession` | `signedOut` |
| `checking` | `error` | `failed` |
| `failed` | `retry` | `checking` |

Any other event leaves the state as it is. Signing in and signing out both leave the page, so they start again from `checking`.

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
