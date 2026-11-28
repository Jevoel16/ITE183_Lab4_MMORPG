'use strict';

const test   = require('node:test');
const assert = require('node:assert/strict');

const { SKIN_TONES, HAIR_COLORS, CLASSES } = require('../server/gameData');
const { validateHero, originStart, withHeroDefaults } = require('../server/hero');
const { heroPerks, getPlayerStats } = require('../server/utils');
const { recolourPairs } = require('../public/js/sprites.js');

const GOOD = {
    name: 'Kaelith', class: 'mage', color: '#2980b9', skin: SKIN_TONES[0], hair: HAIR_COLORS[2],
    origin: 'hermit', trait: 'wise', oath: 1, companion: 'owl',
};

test('validateHero accepts a full set of listed choices', () => {
    assert.deepEqual(validateHero(GOOD), { hero: GOOD });
});

test('validateHero names the first bad choice', () => {
    assert.match(validateHero({ ...GOOD, name: 'Al' }).error, /at least 3/);
    assert.match(validateHero({ ...GOOD, class: 'rogue' }).error, /class/);
    assert.match(validateHero({ ...GOOD, skin: '#123456' }).error, /skin/);
    assert.match(validateHero({ ...GOOD, origin: 'pirate' }).error, /origin/);
    assert.match(validateHero({ ...GOOD, oath: 9 }).error, /oath/);
    assert.match(validateHero({ ...GOOD, oath: '1' }).error, /oath/);
    assert.match(validateHero({ ...GOOD, companion: 'dragon' }).error, /companion/);
    assert.match(validateHero(undefined).error, /name/);
});

test('originStart gives each origin its gifts', () => {
    const orphan = originStart('orphan', 'brave', CLASSES.warrior);
    assert.equal(orphan.gold, 70);
    assert.equal(orphan.inventory.filter(i => i.id === 'health_potion').length, 2);
    assert.equal(orphan.head, null);

    const knight = originStart('knight', 'wise', CLASSES.mage);
    assert.equal(knight.head.id, 'dented_helm');
    assert.equal(knight.maxMp, CLASSES.mage.maxMp + 20);
});

test('heroPerks and getPlayerStats add origin and trait bonuses', () => {
    const base = { class: 'warrior', level: 1, equipment: {} };
    const plain = getPlayerStats(base);
    const knight = getPlayerStats({ ...base, origin: 'knight', trait: 'stalwart' });
    assert.equal(knight.def - plain.def, 5);
    assert.equal(getPlayerStats({ ...base, trait: 'brave' }).crit, 0.1);
    assert.equal(getPlayerStats({ ...base, origin: 'acolyte' }).healMult, 1.2);
    assert.deepEqual(heroPerks({ origin: 'hermit', trait: 'swift' }),
        { def: 0, crit: 0, speed: 0.15, mpRegen: 3, healMult: 1 });
});

test('withHeroDefaults fills looks for heroes saved before hero creation', () => {
    const old = withHeroDefaults({ name: 'Brannoc', class: 'warrior' });
    assert.equal(old.skin, SKIN_TONES[1]);
    assert.equal(old.companion, null);
    assert.equal(withHeroDefaults(GOOD).skin, GOOD.skin);
});

test('recolourPairs maps every reserved key to the chosen colours', () => {
    const pairs = recolourPairs('#ff0000', { skin: '#000000', hair: '#ffffff' });
    assert.equal(pairs.length, 6);
    assert.deepEqual(pairs[0], [[255, 0, 255], [255, 0, 0]]);
    assert.deepEqual(pairs[2], [[0, 255, 255], [0, 0, 0]]);
    assert.deepEqual(pairs[4], [[255, 255, 0], [255, 255, 255]]);
    assert.deepEqual(pairs[5], [[176, 176, 0], [166, 166, 166]]);
});
