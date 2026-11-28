'use strict';

const PROVIDER_KEYS = {
    google: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
    github: ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'],
};

/**
 * Read the sign-in settings from the environment. BASE_URL, SESSION_SECRET
 * and at least one provider are required; a provider with only one of its
 * two keys set is an error rather than silently disabled.
 */
function loadConfig(env) {
    const missing = ['BASE_URL', 'SESSION_SECRET'].filter(k => !env[k]);
    const providers = {};

    for (const [name, [idKey, secretKey]] of Object.entries(PROVIDER_KEYS)) {
        if (env[idKey] && env[secretKey]) {
            providers[name] = { clientId: env[idKey], clientSecret: env[secretKey] };
        } else if (env[idKey] || env[secretKey]) {
            missing.push(env[idKey] ? secretKey : idKey);
        }
    }
    if (Object.keys(providers).length === 0 && missing.length === 0) {
        missing.push('GOOGLE_CLIENT_ID/SECRET or GITHUB_CLIENT_ID/SECRET');
    }
    if (env.SESSION_SECRET && env.SESSION_SECRET.length < 32) {
        missing.push('SESSION_SECRET (at least 32 characters)');
    }
    if (missing.length) {
        throw new Error(`Missing or invalid settings in .env: ${missing.join(', ')}`);
    }

    const baseUrl = env.BASE_URL.replace(/\/+$/, '');
    return {
        baseUrl,
        secureCookie: baseUrl.startsWith('https://'),
        sessionSecret: env.SESSION_SECRET,
        providers,
    };
}

module.exports = { loadConfig };
