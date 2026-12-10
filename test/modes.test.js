'use strict';

/**
 * HTTP-level checks of the auth router in each mode: a real Express app on
 * a random port, with its account store in a temp folder.
 */

const test    = require('node:test');
const assert  = require('node:assert/strict');
const fs      = require('node:fs');
const os      = require('node:os');
const path    = require('node:path');
const express = require('express');

const { loadConfig } = require('../server/config');
const { createAuthRouter } = require('../server/auth');
const { createAccountStore } = require('../server/accounts');
const { SKIN_TONES, HAIR_COLORS, ORIGINS, TRAITS, COMPANIONS } = require('../server/gameData');

const PROD_ENV = {
    BASE_URL: 'http://localhost:3000', SESSION_SECRET: 'x'.repeat(32),
    GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret',
};

/** A hero that passes validateHero: the first option of every list. */
function validHero(overrides = {}) {
    return {
        name:      'Kael',
        class:     'mage',
        color:     '#336699',
        skin:      SKIN_TONES[0],
        hair:      HAIR_COLORS[0],
        origin:    Object.keys(ORIGINS)[0],
        trait:     Object.keys(TRAITS)[0],
        oath:      0,
        companion: Object.keys(COMPANIONS)[0],
        ...overrides,
    };
}

/** Start the router for a config on a random port; returns { base, accounts, close }. */
async function startServer(config) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'etheryn-modes-'));
    const accounts = createAccountStore(path.join(dir, 'accounts.json'));
    const app = express();
    app.use(createAuthRouter({ config, accounts, onLogout: () => {} }));
    const server = await new Promise(resolve => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    return { base, accounts, close: () => new Promise(resolve => server.close(resolve)) };
}

/** POST a hero to /api/dev-login, by default from the server's own origin. */
function devLogin(base, hero, origin = base) {
    return fetch(`${base}/api/dev-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify(hero),
    });
}

test('dev mode: a hero name signs in and keys the dev account', async t => {
    const srv = await startServer(loadConfig({}, 'dev'));
    t.after(srv.close);

    // No cookie: the 401 says dev, so the page skips the login screen
    const anon = await fetch(`${srv.base}/api/me`);
    assert.equal(anon.status, 401);
    assert.equal((await anon.json()).mode, 'dev');

    const res = await devLogin(srv.base, validHero());
    assert.equal(res.status, 200);
    assert.equal((await res.json()).restored, false);
    const cookie = res.headers.get('set-cookie').split(';')[0];
    assert.match(cookie, /^etheryn_dev_session=/);

    // The cookie identifies dev:kael, who has already read the story
    const me = await (await fetch(`${srv.base}/api/me`, { headers: { Cookie: cookie } })).json();
    assert.equal(me.user.key, 'dev:kael');
    assert.equal(me.storySeen, true);

    // The same name later, in other case, finds the saved hero
    srv.accounts.setHero('dev:kael', { name: 'Kael', class: 'mage', level: 4 });
    const again = await devLogin(srv.base, validHero({ name: 'KAEL', class: 'warrior' }));
    assert.equal((await again.json()).restored, true);
});

test('dev mode: an invalid hero or a foreign origin is refused', async t => {
    const srv = await startServer(loadConfig({}, 'dev'));
    t.after(srv.close);

    const short = await devLogin(srv.base, validHero({ name: 'K' }));
    assert.equal(short.status, 400);
    assert.match((await short.json()).error, /at least 3 characters/);

    const foreign = await devLogin(srv.base, validHero(), 'http://evil.example');
    assert.equal(foreign.status, 403);
    assert.equal(srv.accounts.get('dev:kael'), null);
});

test('prod mode: no dev login, OAuth routes present, and the 401 says prod', async t => {
    const srv = await startServer(loadConfig(PROD_ENV, 'prod'));
    t.after(srv.close);

    assert.equal((await devLogin(srv.base, validHero())).status, 404);
    assert.equal((await (await fetch(`${srv.base}/api/me`)).json()).mode, 'prod');
    assert.equal((await fetch(`${srv.base}/login/github`, { redirect: 'manual' })).status, 302);
});
