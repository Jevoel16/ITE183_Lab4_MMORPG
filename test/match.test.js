'use strict';

const test   = require('node:test');
const assert = require('node:assert/strict');
const {
    COUNTDOWN_MS, MatchStatus, matchTransition, createMatch, teamOf, areEnemies, winnerIfOver, arenaSpawns,
} = require('../server/match');

const newMatch = () => createMatch('m1', ['a', 'b'], ['c', 'd'], 0).match;
const fighting = () => matchTransition(matchTransition(newMatch(), { type: 'accept', now: 0 }), { type: 'start' });

test('matchTransition: every allowed transition', () => {
    const pending = newMatch();
    assert.equal(pending.status, MatchStatus.PENDING);
    const countdown = matchTransition(pending, { type: 'accept', now: 1000 });
    assert.equal(countdown.status, MatchStatus.COUNTDOWN);
    assert.equal(countdown.startsAt, 1000 + COUNTDOWN_MS);
    assert.equal(matchTransition(pending, { type: 'decline' }).status, MatchStatus.ENDED);
    assert.equal(matchTransition(pending, { type: 'expire' }).reason, 'expire');
    assert.equal(matchTransition(countdown, { type: 'start' }).status, MatchStatus.FIGHTING);
    const forfeit = matchTransition(countdown, { type: 'win', team: 1, reason: 'forfeit' });
    assert.deepEqual([forfeit.status, forfeit.winner], [MatchStatus.ENDED, 1]);
    const won = matchTransition(fighting(), { type: 'win', team: 0, reason: 'defeat' });
    assert.deepEqual([won.status, won.winner, won.reason], [MatchStatus.ENDED, 0, 'defeat']);
});

test('matchTransition: rejected events return the same match', () => {
    const pending = newMatch();
    assert.equal(matchTransition(pending, { type: 'start' }), pending);
    assert.equal(matchTransition(pending, { type: 'win', team: 0 }), pending);
    const f = fighting();
    assert.equal(matchTransition(f, { type: 'accept', now: 0 }), f);
    const ended = matchTransition(f, { type: 'win', team: 0 });
    assert.equal(matchTransition(ended, { type: 'start' }), ended);
});

test('createMatch needs equal teams with nobody on both sides', () => {
    assert.match(createMatch('x', ['a', 'b'], ['c'], 0).error, /same size \(2 vs 1\)/);
    assert.match(createMatch('x', ['a', 'b'], ['b', 'c'], 0).error, /own party/);
    assert.match(createMatch('x', ['a', 'b', 'c', 'd', 'e'], ['f', 'g', 'h', 'i', 'j'], 0).error, /at most 4/);
    assert.ok(createMatch('x', ['a'], ['b'], 0).match);
});

test('team damage: only opposite teams in a live match are enemies', () => {
    const f = fighting();
    assert.equal(teamOf(f, 'c'), 1);
    assert.equal(teamOf(f, 'z'), -1);
    assert.equal(areEnemies(f, 'a', 'c'), true);
    assert.equal(areEnemies(f, 'a', 'b'), false);
    assert.equal(areEnemies(f, 'a', 'z'), false);
    assert.equal(areEnemies(newMatch(), 'a', 'c'), false);
    assert.equal(areEnemies(null, 'a', 'c'), false);
});

test('winnerIfOver: the other team wins once a whole team is out', () => {
    const m = newMatch();
    assert.equal(winnerIfOver(m, id => id === 'a'), null);
    assert.equal(winnerIfOver(m, id => id === 'a' || id === 'b'), 1);
    assert.equal(winnerIfOver(m, id => id === 'c' || id === 'd'), 0);
    assert.equal(winnerIfOver(m, () => true), null);
});

test('arenaSpawns puts the teams on opposite sides facing each other', () => {
    const spots = arenaSpawns(newMatch(), 1600);
    assert.deepEqual(spots.a, { x: 300, facing: 'right' });
    assert.deepEqual(spots.b, { x: 390, facing: 'right' });
    assert.deepEqual(spots.c, { x: 1300, facing: 'left' });
    assert.deepEqual(spots.d, { x: 1210, facing: 'left' });
});
