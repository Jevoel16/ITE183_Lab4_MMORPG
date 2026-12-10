'use strict';

const crypto  = require('node:crypto');
const express = require('express');

const { validateHero } = require('./hero');

const SESSION_MS    = 60 * 60 * 1000;
const STATE_MS      = 10 * 60 * 1000;

const PROVIDERS = {
    google: {
        authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl:     'https://oauth2.googleapis.com/token',
        profileUrl:   'https://www.googleapis.com/oauth2/v3/userinfo',
        scope:        'openid profile',
    },
    github: {
        authorizeUrl: 'https://github.com/login/oauth/authorize',
        tokenUrl:     'https://github.com/login/oauth/access_token',
        profileUrl:   'https://api.github.com/user',
        scope:        'read:user',
    },
};

// ─── Pure helpers (tested in test/auth.test.js) ────────────────────────────────

function isAllowedPicture(url) {
    try {
        const u = new URL(url);
        const host = u.hostname;
        return u.protocol === 'https:' && (host.endsWith('.googleusercontent.com')
            || host === 'avatars.githubusercontent.com');
    } catch {
        return false;
    }
}

/** Google sends sub/name/picture, GitHub id/login/avatar_url. */
function profileToUser(provider, profile) {
    const id = provider === 'google' ? profile?.sub : profile?.id;
    if (id === undefined || id === null || id === '') return null;
    const name = provider === 'google' ? profile.name : (profile.name || profile.login);
    const picture = provider === 'google' ? profile.picture : profile.avatar_url;
    return {
        key:     `${provider}:${id}`,
        name:    String(name || 'Adventurer').slice(0, 40),
        picture: isAllowedPicture(picture) ? picture : null,
    };
}

function hmac(secret, text) {
    return crypto.createHmac('sha256', secret).update(text).digest('base64url');
}

function signSession(secret, user, now = Date.now()) {
    const payload = Buffer.from(JSON.stringify({ ...user, exp: now + SESSION_MS })).toString('base64url');
    return `${payload}.${hmac(secret, payload)}`;
}

/** Returns the user from a valid, unexpired cookie value, otherwise null. */
function verifySession(secret, value, now = Date.now()) {
    if (typeof value !== 'string') return null;
    const [payload, sig] = value.split('.');
    if (!payload || !sig) return null;
    const expected = Buffer.from(hmac(secret, payload));
    const given    = Buffer.from(sig);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
    try {
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (typeof data.exp !== 'number' || data.exp <= now) return null;
        return { key: data.key, name: data.name, picture: data.picture };
    } catch {
        return null;
    }
}

function parseCookies(header) {
    const out = {};
    for (const part of String(header || '').split(';')) {
        const i = part.indexOf('=');
        if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    }
    return out;
}

/** One-use OAuth states that expire after ten minutes. */
function createStateStore(now = () => Date.now()) {
    const states = new Map();
    return {
        create(provider) {
            for (const [s, v] of states) if (v.expires <= now()) states.delete(s);
            const state = crypto.randomBytes(24).toString('base64url');
            states.set(state, { provider, expires: now() + STATE_MS });
            return state;
        },
        consume(state, provider) {
            const entry = states.get(state);
            states.delete(state);
            return Boolean(entry && entry.provider === provider && entry.expires > now());
        },
    };
}

/** The signed-in user from a request's Cookie header, using the mode's cookie. */
function sessionFromRequest(config, cookieHeader) {
    return verifySession(config.sessionSecret, parseCookies(cookieHeader)[config.cookieName]);
}

/** Dev mode: the hero name is the username, case-insensitively. */
function devUser(heroName) {
    return { key: `dev:${heroName.toLowerCase()}`, name: heroName, picture: null };
}

/**
 * Whether a state-changing request came from this site. Prod compares with
 * BASE_URL; dev has none and is reached by LAN address, so it compares the
 * Origin's host with the Host header.
 */
function isSameOrigin(config, headers) {
    if (!headers.origin) return false;
    if (config.baseUrl) return headers.origin === config.baseUrl;
    try {
        return new URL(headers.origin).host === headers.host;
    } catch {
        return false;
    }
}

// ─── Routes ────────────────────────────────────────────────────────────────────

async function fetchJson(url, options) {
    const res = await fetch(url, options);
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return res.json();
}

/** Sets the signed session cookie for a user, or clears it when user is null. */
function setSessionCookie(res, config, user) {
    const flags = `Path=/; HttpOnly; SameSite=Lax${config.secureCookie ? '; Secure' : ''}`;
    const value = user ? signSession(config.sessionSecret, user) : '';
    const maxAge = user ? SESSION_MS / 1000 : 0;
    res.setHeader('Set-Cookie', `${config.cookieName}=${value}; Max-Age=${maxAge}; ${flags}`);
}

/**
 * Prod sign-in, the same flow as the Lab 3 Jmeet server: /login/<provider>
 * → provider → /<provider>-callback → signed cookie → /. Failures come back
 * as /?signin=<reason> so the login screen can say what went wrong.
 */
function addOAuthRoutes(router, { config, accounts }) {
    const states = createStateStore();

    // One login and one callback route per provider
    for (const [name, provider] of Object.entries(PROVIDERS)) {
        const keys = config.providers[name];
        const redirectUri = `${config.baseUrl}/${name}-callback`;

        router.get(`/login/${name}`, (req, res) => {
            if (!keys) return res.redirect('/?signin=unavailable');
            const url = new URL(provider.authorizeUrl);
            url.search = new URLSearchParams({
                client_id: keys.clientId,
                redirect_uri: redirectUri,
                response_type: 'code',
                scope: provider.scope,
                state: states.create(name),
            }).toString();
            res.redirect(url.toString());
        });

        router.get(`/${name}-callback`, async (req, res) => {
            if (!keys) return res.redirect('/?signin=unavailable');
            if (!states.consume(String(req.query.state || ''), name)) {
                return res.redirect('/?signin=expired');
            }
            if (!req.query.code) return res.redirect('/?signin=denied');

            // Trade the code for a token, then the token for the profile
            try {
                const token = await fetchJson(provider.tokenUrl, {
                    method: 'POST',
                    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: new URLSearchParams({
                        client_id: keys.clientId,
                        client_secret: keys.clientSecret,
                        code: String(req.query.code),
                        redirect_uri: redirectUri,
                        grant_type: 'authorization_code',
                    }),
                });
                if (!token.access_token) throw new Error('no access token in the reply');

                const profile = await fetchJson(provider.profileUrl, {
                    headers: {
                        Authorization: `Bearer ${token.access_token}`,
                        Accept: 'application/json',
                        'User-Agent': 'realms-of-etheryn',
                    },
                });
                const user = profileToUser(name, profile);
                if (!user) throw new Error('profile had no id');

                accounts.upsertUser(user);
                setSessionCookie(res, config, user);
                res.redirect('/');
            } catch (err) {
                console.error(`[AUTH] ${name} sign-in failed: ${err.message}`);
                res.redirect('/?signin=failed');
            }
        });
    }
}

/**
 * Dev sign-in: the hero from the creation screen names the account. The
 * whole hero is checked here so player:join cannot reject it afterwards.
 * A name that already has a saved hero brings that hero back on join.
 */
function addDevLoginRoute(router, { config, accounts }) {
    router.post('/api/dev-login', express.json({ limit: '4kb' }), (req, res) => {
        if (!isSameOrigin(config, req.headers)) return res.status(403).json({ error: 'wrong origin' });
        const result = validateHero(req.body ?? {});
        if (result.error) return res.status(400).json({ error: result.error });

        const user = devUser(result.hero.name);
        accounts.upsertUser(user);
        // The storybook comes before hero creation, so it was already read
        accounts.setStorySeen(user.key);
        setSessionCookie(res, config, user);
        res.json({ user, restored: Boolean(accounts.get(user.key).hero) });
    });
}

/** Sign-in routes for the config's mode, plus the routes both modes share. */
function createAuthRouter({ config, accounts, onLogout }) {
    const router = express.Router();

    router.get('/api/providers', (req, res) => {
        res.json(Object.keys(config.providers));
    });

    // Only one way in per mode
    if (config.mode === 'dev') addDevLoginRoute(router, { config, accounts });
    else addOAuthRoutes(router, { config, accounts });

    // 401 carries the mode, so the page knows whether to show the login screen
    router.get('/api/me', (req, res) => {
        const user = sessionFromRequest(config, req.headers.cookie);
        if (!user) return res.status(401).json({ error: 'not signed in', mode: config.mode });
        const account = accounts.get(user.key);
        res.json({
            user,
            hero: account?.hero ? { name: account.hero.name, class: account.hero.class, level: account.hero.level } : null,
            storySeen: Boolean(account?.storySeen),
        });
    });

    router.post('/api/story-seen', (req, res) => {
        const user = sessionFromRequest(config, req.headers.cookie);
        if (!user) return res.status(401).json({ error: 'not signed in' });
        accounts.setStorySeen(user.key);
        res.json({ ok: true });
    });

    router.post('/logout', (req, res) => {
        if (!isSameOrigin(config, req.headers)) return res.status(403).json({ error: 'wrong origin' });
        const user = sessionFromRequest(config, req.headers.cookie);
        if (user) onLogout(user.key);
        setSessionCookie(res, config, null);
        res.json({ ok: true });
    });

    return router;
}

module.exports = {
    isAllowedPicture, profileToUser, devUser, isSameOrigin,
    signSession, verifySession, parseCookies, createStateStore, sessionFromRequest,
    createAuthRouter,
};
