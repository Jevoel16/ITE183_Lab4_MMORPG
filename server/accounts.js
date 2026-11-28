'use strict';

const fs   = require('node:fs');
const path = require('node:path');

/**
 * Accounts live in one JSON file: { "<provider>:<id>": { user, hero, storySeen } }.
 * Reads come from memory; every change rewrites the file through a temp file
 * and a rename, so a crash mid-write leaves the old file intact.
 */
function createAccountStore(file) {
    let data = {};
    try {
        data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
        if (err.code !== 'ENOENT') throw new Error(`Could not read ${file}: ${err.message}`);
    }

    function save() {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
        fs.renameSync(tmp, file);
    }

    function update(key, patch) {
        data[key] = { ...(data[key] ?? { hero: null, storySeen: false }), ...patch };
        save();
        return data[key];
    }

    return {
        get: key => data[key] ?? null,
        upsertUser: user => update(user.key, { user }),
        setHero: (key, hero) => update(key, { hero }),
        setStorySeen: key => update(key, { storySeen: true }),
    };
}

module.exports = { createAccountStore };
