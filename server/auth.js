'use strict';

const crypto  = require('node:crypto');
const express = require('express');

const COOKIE_NAME   = 'etheryn_session';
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

function sessionFromRequest(secret, cookieHeader) {
    return verifySession(secret, parseCookies(cookieHeader)[COOKIE_NAME]);
}

// ─── Routes ────────────────────────────────────────────────────────────────────

async function fetchJson(url, options) {
    const res = await fetch(url, options);
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return res.json();
}

/**
 * Same flow as the Lab 3 Jmeet server: /login/<provider> → provider →
 * /<provider>-callback → signed cookie → /. Failures come back as
 * /?signin=<reason> so the login screen can say what went wrong.
 */
function createAuthRouter({ config, accounts, onLogout }) {
    const router = express.Router();
    const states = createStateStore();
    const cookieFlags = `Path=/; HttpOnly; SameSite=Lax${config.secureCookie ? '; Secure' : ''}`;

    router.get('/api/providers', (req, res) => {
        res.json(Object.keys(config.providers));
    });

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
                res.setHeader('Set-Cookie',
                    `${COOKIE_NAME}=${signSession(config.sessionSecret, user)}; Max-Age=${SESSION_MS / 1000}; ${cookieFlags}`);
                res.redirect('/');
            } catch (err) {
                console.error(`[AUTH] ${name} sign-in failed: ${err.message}`);
                res.redirect('/?signin=failed');
            }
        });
    }

    router.get('/api/me', (req, res) => {
        const user = sessionFromRequest(config.sessionSecret, req.headers.cookie);
        if (!user) return res.status(401).json({ error: 'not signed in' });
        const account = accounts.get(user.key);
        res.json({
            user,
            hero: account?.hero ? { name: account.hero.name, class: account.hero.class, level: account.hero.level } : null,
            storySeen: Boolean(account?.storySeen),
        });
    });

    router.post('/api/story-seen', (req, res) => {
        const user = sessionFromRequest(config.sessionSecret, req.headers.cookie);
        if (!user) return res.status(401).json({ error: 'not signed in' });
        accounts.setStorySeen(user.key);
        res.json({ ok: true });
    });

    router.post('/logout', (req, res) => {
        if (req.headers.origin !== config.baseUrl) return res.status(403).json({ error: 'wrong origin' });
        const user = sessionFromRequest(config.sessionSecret, req.headers.cookie);
        if (user) onLogout(user.key);
        res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Max-Age=0; ${cookieFlags}`);
        res.json({ ok: true });
    });

    return router;
}

module.exports = {
    COOKIE_NAME,
    isAllowedPicture, profileToUser,
    signSession, verifySession, parseCookies, createStateStore, sessionFromRequest,
    createAuthRouter,
};
