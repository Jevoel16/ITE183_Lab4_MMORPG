'use strict';

const test   = require('node:test');
const assert = require('node:assert/strict');
const { AimStatus, NOT_AIMING, aimTransition, targetError, canvasClickAction } = require('../public/js/targeting.js');

test('canvasClickAction: a touch or pen tap acts like a right-click', () => {
    assert.equal(canvasClickAction(false, 'touch'), 'world');
    assert.equal(canvasClickAction(false, 'pen'), 'world');
});

test('canvasClickAction: a mouse click only selects players', () => {
    assert.equal(canvasClickAction(false, 'mouse'), 'select');
    assert.equal(canvasClickAction(false, undefined), 'select');
});

test('canvasClickAction: while aiming, any click or tap casts', () => {
    assert.equal(canvasClickAction(true, 'mouse'), 'confirm');
    assert.equal(canvasClickAction(true, 'touch'), 'confirm');
});

const aiming = i => ({ status: AimStatus.AIMING, skillIndex: i });
const CTX = { enemyIds: ['rival'], blockedIds: ['busy'] };
const monster = (hp = 10) => ({ kind: 'monster', id: 'm1', entity: { hp, isDead: hp <= 0 } });
const player = (id, downed = false) => ({ kind: 'player', id, entity: { downed } });

test('aimTransition: every allowed transition', () => {
    assert.deepEqual(aimTransition(NOT_AIMING, { type: 'aim', skillIndex: 0 }), aiming(0));
    assert.deepEqual(aimTransition(aiming(0), { type: 'aim', skillIndex: 2 }), aiming(2));
    assert.equal(aimTransition(aiming(0), { type: 'aim', skillIndex: 0 }), NOT_AIMING);
    assert.equal(aimTransition(aiming(1), { type: 'confirm' }), NOT_AIMING);
    assert.equal(aimTransition(aiming(1), { type: 'cancel' }), NOT_AIMING);
});

test('aimTransition: confirm and cancel do nothing when not aiming', () => {
    assert.equal(aimTransition(NOT_AIMING, { type: 'confirm' }), NOT_AIMING);
    assert.equal(aimTransition(NOT_AIMING, { type: 'cancel' }), NOT_AIMING);
});

test('targetError: enemy skills take live monsters and players you may fight', () => {
    const fireball = { targeting: 'enemy', kind: 'damage' };
    assert.equal(targetError(fireball, monster(), CTX), null);
    assert.equal(targetError(fireball, player('rival'), CTX), null);
    assert.equal(targetError(fireball, monster(0), CTX), 'Pick an enemy.');
    assert.equal(targetError(fireball, player('friend'), CTX), 'Pick an enemy.');
    assert.equal(targetError(fireball, player('rival', true), CTX), 'Pick an enemy.');
    assert.equal(targetError(fireball, null, CTX), 'Pick an enemy.');
});

test('targetError: heals take standing allies, Revive only fallen ones', () => {
    const mend = { targeting: 'ally', kind: 'heal_ally' };
    const revive = { targeting: 'ally', kind: 'revive' };
    assert.equal(targetError(mend, player('me'), CTX), null);
    assert.equal(targetError(mend, player('busy'), CTX), 'Pick an ally.');
    assert.equal(targetError(mend, monster(), CTX), 'Pick an ally.');
    assert.equal(targetError(revive, player('friend', true), CTX), null);
    assert.equal(targetError(revive, player('friend'), CTX), 'Pick a fallen ally.');
});
