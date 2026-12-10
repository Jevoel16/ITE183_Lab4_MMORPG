'use strict';

const path = require('node:path');

const PROVIDER_KEYS = {
    google: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
    github: ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'],
};

const DATA_ROOT = path.join(__dirname, '..', 'data');

/**
 * Dev mode has no real sign-in (anyone may pick any name), so its cookie
 * secret protects nothing and can be fixed. A fixed secret keeps players
 * signed in across nodemon restarts. Prod never uses it.
 */
const DEV_SESSION_SECRET = 'etheryn-dev-mode-not-a-secret-0000000000';

/** `--dev` on the command line selects dev mode; anything else is prod. */
function modeFromArgs(argv) {
    return argv.includes('--dev') ? 'dev' : 'prod';
}

/** Settings for `npm run dev`: no .env needed, players are known by hero name. */
function devConfig() {
    return {
        mode:          'dev',
        baseUrl:       null,
        secureCookie:  false,
        sessionSecret: DEV_SESSION_SECRET,
        cookieName:    'etheryn_dev_session',
        providers:     {},
        dataDir:       path.join(DATA_ROOT, 'dev'),
    };
}

/**
 * Settings for `npm run prod`, read from the environment. BASE_URL,
 * SESSION_SECRET and at least one provider are required; a provider with
 * only one of its two keys set is an error rather than silently disabled.
 */
function prodConfig(env) {
    const missing = ['BASE_URL', 'SESSION_SECRET'].filter(k => !env[k]);
    const providers = {};

    // Collect each provider that has both keys; a half-set one is reported
    for (const [name, [idKey, secretKey]] of Object.entries(PROVIDER_KEYS)) {
        if (env[idKey] && env[secretKey]) {
            providers[name] = { clientId: env[idKey], clientSecret: env[secretKey] };
        } else if (env[idKey] || env[secretKey]) {
            missing.push(env[idKey] ? secretKey : idKey);
        }
    }
    // At least one provider, unless something else is already missing
    if (Object.keys(providers).length === 0 && missing.length === 0) {
        missing.push('GOOGLE_CLIENT_ID/SECRET or GITHUB_CLIENT_ID/SECRET');
    }
    // A short secret makes the session cookie easy to forge
    if (env.SESSION_SECRET && env.SESSION_SECRET.length < 32) {
        missing.push('SESSION_SECRET (at least 32 characters)');
    }
    if (missing.length) {
        throw new Error(`Missing or invalid settings in .env: ${missing.join(', ')}`);
    }

    const baseUrl = env.BASE_URL.replace(/\/+$/, '');
    return {
        mode:          'prod',
        baseUrl,
        secureCookie:  baseUrl.startsWith('https://'),
        sessionSecret: env.SESSION_SECRET,
        cookieName:    'etheryn_session',
        providers,
        dataDir:       path.join(DATA_ROOT, 'prod'),
    };
}

/** The settings for the given mode ('dev' or 'prod'). */
function loadConfig(env, mode = 'prod') {
    return mode === 'dev' ? devConfig() : prodConfig(env);
}

module.exports = { DATA_ROOT, DEV_SESSION_SECRET, modeFromArgs, loadConfig };
