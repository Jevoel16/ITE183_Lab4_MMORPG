'use strict';

const test   = require('node:test');
const assert = require('node:assert/strict');
const {
    MAX_PARTY, INVITE_MS, InviteStatus, inviteTransition, createPartyBook, canRelayVoice,
} = require('../server/party');

const pending = { fromId: 'a', toId: 'b', status: InviteStatus.PENDING, expires: 1 };

test('inviteTransition: a pending invite can be accepted, declined or expire', () => {
    assert.equal(inviteTransition(pending, { type: 'accept' }).status, InviteStatus.ACCEPTED);
    assert.equal(inviteTransition(pending, { type: 'decline' }).status, InviteStatus.DECLINED);
    assert.equal(inviteTransition(pending, { type: 'expire' }).status, InviteStatus.EXPIRED);
});

test('inviteTransition: a finished invite never changes', () => {
    const accepted = inviteTransition(pending, { type: 'accept' });
    assert.equal(inviteTransition(accepted, { type: 'decline' }), accepted);
    const expired = inviteTransition(pending, { type: 'expire' });
    assert.equal(inviteTransition(expired, { type: 'accept' }), expired);
});

test('accepting an invite makes a party led by the inviter', () => {
    const book = createPartyBook(() => 0);
    assert.ok(book.invite('a', 'b').invite);
    const { party } = book.respond('b', 'a', true);
    assert.deepEqual(party.members, ['a', 'b']);
    assert.equal(party.leaderId, 'a');
    assert.equal(book.sameParty('a', 'b'), true);
});

test('invites are refused for yourself, party members, full parties and repeats', () => {
    const book = createPartyBook(() => 0);
    assert.match(book.invite('a', 'a').error, /yourself/);
    book.invite('a', 'b');
    assert.match(book.invite('a', 'b').error, /already invited/);
    book.respond('b', 'a', true);
    assert.match(book.invite('c', 'b').error, /already in a party/);
    for (const id of ['c', 'd']) { book.invite('a', id); book.respond(id, 'a', true); }
    assert.equal(book.partyOf('a').members.length, MAX_PARTY);
    assert.match(book.invite('a', 'e').error, /holds 4/);
});

test('a declined or expired invite does not join anyone', () => {
    let t = 0;
    const book = createPartyBook(() => t);
    book.invite('a', 'b');
    assert.deepEqual(book.respond('b', 'a', false), { declined: true });
    assert.equal(book.partyOf('b'), null);
    book.invite('a', 'c');
    t = INVITE_MS;
    assert.match(book.respond('c', 'a', true).error, /expired/);
    assert.equal(book.partyOf('c'), null);
});

test('leaving hands the lead over, and a party of one disbands', () => {
    const book = createPartyBook(() => 0);
    for (const id of ['b', 'c']) { book.invite('a', id); book.respond(id, 'a', true); }
    const afterLeader = book.leave('a');
    assert.equal(afterLeader.party.leaderId, 'b');
    assert.deepEqual(afterLeader.removed, ['a']);
    const disband = book.leave('b');
    assert.equal(disband.party, null);
    assert.deepEqual(disband.removed, ['b', 'c']);
    assert.equal(book.partyOf('c'), null);
});

test('only the leader can kick, and only a member', () => {
    const book = createPartyBook(() => 0);
    for (const id of ['b', 'c']) { book.invite('a', id); book.respond(id, 'a', true); }
    assert.match(book.kick('b', 'c').error, /leader/);
    assert.match(book.kick('a', 'z').error, /aren't in your party/);
    assert.deepEqual(book.kick('a', 'c').party.members, ['a', 'b']);
});

test('voice signals only pass between party members who joined voice', () => {
    const book = createPartyBook(() => 0);
    book.invite('a', 'b'); book.respond('b', 'a', true);
    const voice = new Set(['a', 'b', 'x']);
    assert.equal(canRelayVoice(book, voice, 'a', 'b'), true);
    assert.equal(canRelayVoice(book, voice, 'a', 'x'), false);
    assert.equal(canRelayVoice(book, new Set(['a']), 'a', 'b'), false);
    assert.equal(canRelayVoice(book, voice, 'a', 'a'), false);
});
