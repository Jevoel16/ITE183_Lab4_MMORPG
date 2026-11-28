'use strict';

const {
    CLASSES, ITEMS, SKIN_TONES, HAIR_COLORS, ORIGINS, TRAITS, OATHS, COMPANIONS,
} = require('./gameData');
const { sanitise } = require('./utils');

const COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

/**
 * Check a hero from the creation screen. Every choice must be one of the
 * listed options; the name must be 3–20 characters after sanitising.
 * Returns { hero } or { error } with a message the player can act on.
 */
function validateHero(input = {}) {
    const name = sanitise(input.name, 20);
    if (name.length < 3) return { error: 'Give your hero a name of at least 3 characters.' };

    const checks = [
        [CLASSES[input.class], 'Pick a class.'],
        [COLOR_RE.test(input.color ?? ''), 'Pick a colour.'],
        [SKIN_TONES.includes(input.skin), 'Pick a skin tone.'],
        [HAIR_COLORS.includes(input.hair), 'Pick a hair colour.'],
        [ORIGINS[input.origin], 'Pick an origin.'],
        [TRAITS[input.trait], 'Pick a trait.'],
        [Number.isInteger(input.oath) && OATHS[input.oath], 'Pick an oath.'],
        [COMPANIONS[input.companion], 'Pick a companion.'],
    ];
    const failed = checks.find(([ok]) => !ok);
    if (failed) return { error: failed[1] };

    const { class: cls, color, skin, hair, origin, trait, oath, companion } = input;
    return { hero: { name, class: cls, color, skin, hair, origin, trait, oath, companion } };
}

/**
 * One-time gifts for a brand-new hero: extra gold, potions in the bag and a
 * head item. Returns the changes to apply on top of the class defaults.
 */
function originStart(originId, traitId, classData) {
    const origin = ORIGINS[originId] ?? {};
    const trait  = TRAITS[traitId] ?? {};
    const inventory = [];
    for (const [itemId, count] of Object.entries(origin.potions ?? {})) {
        for (let i = 0; i < count; i++) inventory.push({ ...ITEMS[itemId] });
    }
    return {
        gold:     40 + (origin.gold ?? 0),
        maxMp:    classData.maxMp + (trait.maxMp ?? 0),
        inventory,
        head:     origin.headItem ? { ...ITEMS[origin.headItem] } : null,
    };
}

/** Defaults for heroes saved before hero creation had these choices. */
function withHeroDefaults(hero) {
    return {
        skin: SKIN_TONES[1], hair: HAIR_COLORS[1], origin: null, trait: null, oath: null, companion: null,
        ...hero,
    };
}

module.exports = { validateHero, originStart, withHeroDefaults };
