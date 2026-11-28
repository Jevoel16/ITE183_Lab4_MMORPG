# State machines

## Auth (client)
Owner: `public/js/auth.js` (`authTransition`). The page renders the login screen from the status in `renderAuth()` in `public/index.html`.

| State | Data | Shown |
|---|---|---|
| `checking` | none | "Checking your session…" |
| `signedOut` | `providers`, `notice` | A button per provider, and the sign-in error if there was one |
| `failed` | `message` | The error and a Try again button |
| `signedIn` | `me` (`user`, `hero`, `storySeen`) | Story and hero creation for new accounts, the game for returning ones |

| From | Event | To |
|---|---|---|
| `checking` | `session` | `signedIn` |
| `checking` | `noSession` | `signedOut` |
| `checking` | `error` | `failed` |
| `failed` | `retry` | `checking` |

Any other event leaves the state as it is. Signing in and signing out both leave the page, so they start again from `checking`.
