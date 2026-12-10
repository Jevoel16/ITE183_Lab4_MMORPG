/**
 * Auth — Realms of Etheryn
 * Asks the server who is signed in and decides which screen comes first.
 * The sign-in itself is a plain link to /login/<provider>; see server/auth.js.
 */

const AuthStatus = Object.freeze({
    CHECKING:   'checking',
    SIGNED_OUT: 'signedOut',
    SIGNED_IN:  'signedIn',
    GUEST:      'guest',
    FAILED:     'failed',
});

/** Dev mode: the storybook was read in this browser (there is no account yet). */
const DEV_STORY_KEY = 'etheryn.dev.storySeen';

const SIGNIN_NOTICES = {
    expired:     'That sign-in took too long. Try again.',
    denied:      'Sign-in was cancelled.',
    failed:      "Couldn't finish signing in with the provider. Try again.",
    unavailable: "That sign-in option isn't set up on this server.",
};

/** (state, event) → next state. Events: session, noSession, guest, error, retry. */
function authTransition(state, event) {
    switch (state.status) {
        case AuthStatus.CHECKING:
            if (event.type === 'session')   return { status: AuthStatus.SIGNED_IN, me: event.me };
            if (event.type === 'noSession') return { status: AuthStatus.SIGNED_OUT, providers: event.providers, notice: event.notice ?? null };
            if (event.type === 'guest')     return { status: AuthStatus.GUEST };
            if (event.type === 'error')     return { status: AuthStatus.FAILED, message: event.message };
            break;
        case AuthStatus.FAILED:
            if (event.type === 'retry') return { status: AuthStatus.CHECKING };
            break;
        case AuthStatus.GUEST:
            // Dev sign-in happens on the page (hero creation), not by leaving it
            if (event.type === 'session') return { status: AuthStatus.SIGNED_IN, me: event.me };
            break;
        case AuthStatus.SIGNED_OUT:
        case AuthStatus.SIGNED_IN:
            break;
    }
    return state;
}

/** The screen a signed-in player lands on: game, story (first visit) or hero creation. */
function firstScreen(me) {
    if (me.hero) return 'game-screen';
    return me.storySeen ? 'char-screen' : 'story-screen';
}

async function checkSession(fetchFn = fetch, search = '') {
    try {
        const res = await fetchFn('/api/me', { credentials: 'same-origin' });
        if (res.ok) return { type: 'session', me: await res.json() };
        if (res.status !== 401) return { type: 'error', message: `The server answered ${res.status}.` };
        // Dev mode has no login screen: play as a guest until the hero is named
        const reply = await res.json().catch(() => ({}));
        if (reply.mode === 'dev') return { type: 'guest' };
        const providers = await (await fetchFn('/api/providers')).json();
        const reason = new URLSearchParams(search).get('signin');
        return { type: 'noSession', providers, notice: SIGNIN_NOTICES[reason] ?? null };
    } catch {
        return { type: 'error', message: "Can't reach the game server. Is it running?" };
    }
}

if (typeof module !== 'undefined') module.exports = { AuthStatus, DEV_STORY_KEY, authTransition, firstScreen, checkSession };
