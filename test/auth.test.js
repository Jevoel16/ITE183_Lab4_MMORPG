'use strict';

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const os     = require('node:os');
const path   = require('node:path');

const { loadConfig, modeFromArgs } = require('../server/config');
const {
    isAllowedPicture, profileToUser, devUser, isSameOrigin,
    signSession, verifySession, parseCookies, createStateStore, sessionFromRequest,
} = require('../server/auth');
const { createAccountStore, migrateLegacyStore } = require('../server/accounts');
const { AuthStatus, authTransition, firstScreen, checkSession } = require('../public/js/auth.js');

const SECRET = 'x'.repeat(32);
const BASE = { BASE_URL: 'http://localhost:3000/', SESSION_SECRET: SECRET };

test('loadConfig accepts one provider and trims the base URL', () => {
    const cfg = loadConfig({ ...BASE, GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret' });
    assert.equal(cfg.baseUrl, 'http://localhost:3000');
    assert.equal(cfg.secureCookie, false);
    assert.deepEqual(Object.keys(cfg.providers), ['github']);
});

test('loadConfig fails on no provider, a half-set provider or a short secret', () => {
    assert.throws(() => loadConfig(BASE), /GOOGLE_CLIENT_ID\/SECRET or GITHUB/);
    assert.throws(() => loadConfig({ ...BASE, GOOGLE_CLIENT_ID: 'id' }), /GOOGLE_CLIENT_SECRET/);
    assert.throws(() => loadConfig({ ...BASE, SESSION_SECRET: 'short', GITHUB_CLIENT_ID: 'a', GITHUB_CLIENT_SECRET: 'b' }),
        /at least 32/);
    assert.throws(() => loadConfig({}), /BASE_URL, SESSION_SECRET/);
});

test('profileToUser reads Google and GitHub profiles', () => {
    assert.deepEqual(profileToUser('google', { sub: '42', name: 'Ana', picture: 'https://lh3.googleusercontent.com/a' }),
        { key: 'google:42', name: 'Ana', picture: 'https://lh3.googleusercontent.com/a' });
    assert.deepEqual(profileToUser('github', { id: 7, login: 'jev', avatar_url: 'https://evil.example/x.png' }),
        { key: 'github:7', name: 'jev', picture: null });
    assert.equal(profileToUser('google', {}), null);
});

test('isAllowedPicture only allows https avatars from the two providers', () => {
    assert.equal(isAllowedPicture('https://avatars.githubusercontent.com/u/1'), true);
    assert.equal(isAllowedPicture('http://avatars.githubusercontent.com/u/1'), false);
    assert.equal(isAllowedPicture('https://googleusercontent.com.evil.example/a'), false);
    assert.equal(isAllowedPicture('not a url'), false);
});

test('a signed session verifies until it expires', () => {
    const user = { key: 'github:7', name: 'jev', picture: null };
    const cookie = signSession(SECRET, user, 1000);
    assert.deepEqual(verifySession(SECRET, cookie, 2000), user);
    assert.equal(verifySession(SECRET, cookie, 1000 + 60 * 60 * 1000), null);
});

test('a tampered or foreign session is rejected', () => {
    const cookie = signSession(SECRET, { key: 'github:7', name: 'jev', picture: null }, 1000);
    const [payload, sig] = cookie.split('.');
    const forged = Buffer.from(JSON.stringify({ key: 'google:1', exp: 9e15 })).toString('base64url');
    assert.equal(verifySession(SECRET, `${forged}.${sig}`, 2000), null);
    assert.equal(verifySession('y'.repeat(32), cookie, 2000), null);
    assert.equal(verifySession(SECRET, payload, 2000), null);
    assert.equal(verifySession(SECRET, undefined), null);
});

test('parseCookies splits a cookie header', () => {
    assert.deepEqual(parseCookies('a=1; etheryn_session=abc.def'), { a: '1', etheryn_session: 'abc.def' });
    assert.deepEqual(parseCookies(undefined), {});
});

test('an OAuth state works once, for its own provider, within ten minutes', () => {
    let now = 0;
    const states = createStateStore(() => now);
    const s1 = states.create('google');
    assert.equal(states.consume(s1, 'github'), false);
    const s2 = states.create('google');
    assert.equal(states.consume(s2, 'google'), true);
    assert.equal(states.consume(s2, 'google'), false);
    const s3 = states.create('github');
    now = 10 * 60 * 1000;
    assert.equal(states.consume(s3, 'github'), false);
});

test('the account store survives a reload', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'etheryn-')), 'accounts.json');
    const store = createAccountStore(file);
    assert.equal(store.get('github:7'), null);
    store.upsertUser({ key: 'github:7', name: 'jev', picture: null });
    store.setHero('github:7', { name: 'Kael', class: 'mage', level: 2 });
    store.setStorySeen('github:7');

    const again = createAccountStore(file);
    assert.deepEqual(again.get('github:7'), {
        user: { key: 'github:7', name: 'jev', picture: null },
        hero: { name: 'Kael', class: 'mage', level: 2 },
        storySeen: true,
    });
    assert.equal(fs.existsSync(`${file}.tmp`), false);
});

test('authTransition: every allowed transition', () => {
    const checking = { status: AuthStatus.CHECKING };
    assert.equal(authTransition(checking, { type: 'session', me: {} }).status, AuthStatus.SIGNED_IN);
    assert.deepEqual(authTransition(checking, { type: 'noSession', providers: ['google'] }),
        { status: AuthStatus.SIGNED_OUT, providers: ['google'], notice: null });
    const failed = authTransition(checking, { type: 'error', message: 'down' });
    assert.deepEqual(failed, { status: AuthStatus.FAILED, message: 'down' });
    assert.deepEqual(authTransition(failed, { type: 'retry' }), checking);
});

test('authTransition: rejected transitions keep the state', () => {
    const signedIn = { status: AuthStatus.SIGNED_IN, me: {} };
    assert.equal(authTransition(signedIn, { type: 'noSession', providers: [] }), signedIn);
    const signedOut = { status: AuthStatus.SIGNED_OUT, providers: [], notice: null };
    assert.equal(authTransition(signedOut, { type: 'retry' }), signedOut);
});

test('firstScreen: story on a first visit, then hero creation, then the game', () => {
    assert.equal(firstScreen({ hero: null, storySeen: false }), 'story-screen');
    assert.equal(firstScreen({ hero: null, storySeen: true }), 'char-screen');
    assert.equal(firstScreen({ hero: { name: 'Kael' }, storySeen: true }), 'game-screen');
});

test('checkSession maps 401 plus a sign-in reason to a notice', async () => {
    const fake = async url => url === '/api/me'
        ? { ok: false, status: 401, json: async () => ({ error: 'not signed in', mode: 'prod' }) }
        : { ok: true, json: async () => ['github'] };
    assert.deepEqual(await checkSession(fake, '?signin=denied'),
        { type: 'noSession', providers: ['github'], notice: 'Sign-in was cancelled.' });
    assert.equal((await checkSession(async () => { throw new Error('offline'); })).type, 'error');
});

// ─── Dev and prod modes ────────────────────────────────────────────────────────

const PROD_ENV = { ...BASE, GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret' };

test('modeFromArgs: --dev selects dev, anything else prod', () => {
    assert.equal(modeFromArgs(['--dev']), 'dev');
    assert.equal(modeFromArgs([]), 'prod');
    assert.equal(modeFromArgs(['--devx']), 'prod');
});

test('dev config needs no .env and keeps its cookie and data apart from prod', () => {
    const dev = loadConfig({}, 'dev');
    const prod = loadConfig(PROD_ENV, 'prod');
    assert.equal(dev.mode, 'dev');
    assert.deepEqual(dev.providers, {});
    assert.notEqual(dev.cookieName, prod.cookieName);
    assert.notEqual(dev.sessionSecret, prod.sessionSecret);
    assert.match(dev.dataDir, /data[\\/]dev$/);
    assert.match(prod.dataDir, /data[\\/]prod$/);
    assert.throws(() => loadConfig({}, 'prod'), /BASE_URL, SESSION_SECRET/);
});

test('devUser keys the account by the hero name, ignoring case', () => {
    assert.deepEqual(devUser('Kael'), { key: 'dev:kael', name: 'Kael', picture: null });
    assert.equal(devUser('KAEL').key, devUser('kael').key);
});

test('a dev session is never accepted in prod, even with the same secret', () => {
    const dev = loadConfig({}, 'dev');
    const prod = { ...loadConfig(PROD_ENV, 'prod'), sessionSecret: dev.sessionSecret };
    const header = `${dev.cookieName}=${signSession(dev.sessionSecret, devUser('Kael'))}`;
    assert.equal(sessionFromRequest(dev, header).key, 'dev:kael');
    assert.equal(sessionFromRequest(prod, header), null);
});

test('isSameOrigin: prod compares with BASE_URL, dev with the Host header', () => {
    const prod = loadConfig(PROD_ENV, 'prod');
    const dev = loadConfig({}, 'dev');
    assert.equal(isSameOrigin(prod, { origin: 'http://localhost:3000' }), true);
    assert.equal(isSameOrigin(prod, { origin: 'http://evil.example' }), false);
    assert.equal(isSameOrigin(dev, { origin: 'http://192.168.1.5:3000', host: '192.168.1.5:3000' }), true);
    assert.equal(isSameOrigin(dev, { origin: 'http://evil.example', host: '192.168.1.5:3000' }), false);
    assert.equal(isSameOrigin(dev, { host: '192.168.1.5:3000' }), false);
    assert.equal(isSameOrigin(dev, { origin: 'null', host: 'x' }), false);
});

test('migrateLegacyStore moves data/accounts.json to prod once, never over a prod file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'etheryn-'));
    const prodDir = path.join(root, 'prod');
    assert.equal(migrateLegacyStore(root, prodDir), 'none');

    fs.writeFileSync(path.join(root, 'accounts.json'), '{"google:1":{}}');
    assert.equal(migrateLegacyStore(root, prodDir), 'moved');
    assert.equal(fs.readFileSync(path.join(prodDir, 'accounts.json'), 'utf8'), '{"google:1":{}}');
    assert.equal(fs.existsSync(path.join(root, 'accounts.json')), false);

    fs.writeFileSync(path.join(root, 'accounts.json'), '{"github:2":{}}');
    assert.equal(migrateLegacyStore(root, prodDir), 'conflict');
    assert.equal(fs.readFileSync(path.join(prodDir, 'accounts.json'), 'utf8'), '{"google:1":{}}');
});

test('authTransition: a dev guest signs in on the page; other events keep it a guest', () => {
    const guest = authTransition({ status: AuthStatus.CHECKING }, { type: 'guest' });
    assert.deepEqual(guest, { status: AuthStatus.GUEST });
    assert.equal(authTransition(guest, { type: 'retry' }), guest);
    assert.equal(authTransition(guest, { type: 'session', me: {} }).status, AuthStatus.SIGNED_IN);
});

test('checkSession turns a dev-mode 401 into a guest, without asking for providers', async () => {
    const asked = [];
    const fake = async url => {
        asked.push(url);
        return { ok: false, status: 401, json: async () => ({ error: 'not signed in', mode: 'dev' }) };
    };
    assert.deepEqual(await checkSession(fake, ''), { type: 'guest' });
    assert.deepEqual(asked, ['/api/me']);
});
