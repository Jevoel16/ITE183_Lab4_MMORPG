'use strict';

const test   = require('node:test');
const assert = require('node:assert/strict');
const { parseHex, shadeOf } = require('../public/js/sprites.js');

test('parseHex reads six-digit colours', () => {
    assert.deepEqual(parseHex('#4fc3f7'), [79, 195, 247]);
});

test('parseHex expands three-digit colours', () => {
    assert.deepEqual(parseHex('#f80'), [255, 136, 0]);
});

test('parseHex falls back to the default blue on bad input', () => {
    assert.deepEqual(parseHex('red'), [79, 195, 247]);
    assert.deepEqual(parseHex(undefined), [79, 195, 247]);
    assert.deepEqual(parseHex('#12345'), [79, 195, 247]);
});

test('shadeOf darkens each channel to 65%', () => {
    assert.deepEqual(shadeOf([200, 100, 0]), [130, 65, 0]);
});

test('every sprite sheet and item icon the client loads exists on disk', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const { SHEETS, itemIconSrc } = require('../public/js/sprites.js');
    const { ITEMS } = require('../server/gameData');
    const pub = path.join(__dirname, '..', 'public');
    for (const sheet of Object.values(SHEETS)) {
        assert.ok(fs.existsSync(path.join(pub, 'sprites', sheet.src)), sheet.src);
        assert.ok(fs.existsSync(path.join(pub, 'sprites', sheet.src.replace('-sheet.png', '.toml'))), sheet.src);
    }
    for (const id of Object.keys(ITEMS)) {
        assert.ok(fs.existsSync(path.join(pub, itemIconSrc(id))), id);
    }
});
