'use strict';

const fs   = require('node:fs');
const path = require('node:path');

/**
 * Accounts live in one JSON file per mode: { "<key>": { user, hero, storySeen } },
 * where key is "google:<id>"/"github:<id>" in prod and "dev:<name>" in dev.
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

/**
 * Before dev and prod had their own folders, accounts lived in
 * <dataRoot>/accounts.json. Those are OAuth accounts, so move the file to
 * <prodDir>/accounts.json once. A file already in prodDir is never
 * overwritten. Returns what happened: 'moved', 'conflict' or 'none'.
 */
function migrateLegacyStore(dataRoot, prodDir) {
    const legacy = path.join(dataRoot, 'accounts.json');
    const target = path.join(prodDir, 'accounts.json');
    if (!fs.existsSync(legacy)) return 'none';
    // Both exist: leave them alone rather than lose either
    if (fs.existsSync(target)) return 'conflict';
    fs.mkdirSync(prodDir, { recursive: true });
    fs.renameSync(legacy, target);
    return 'moved';
}

module.exports = { createAccountStore, migrateLegacyStore };
