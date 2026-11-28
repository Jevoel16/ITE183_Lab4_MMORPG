'use strict';

const test   = require('node:test');
const assert = require('node:assert/strict');
const { VoiceStatus, voiceTransition, isSpeaking } = require('../public/js/voice.js');

const off = { status: VoiceStatus.OFF };

test('voiceTransition: every allowed transition', () => {
    const requesting = voiceTransition(off, { type: 'join' });
    assert.equal(requesting.status, VoiceStatus.REQUESTING);
    const connected = voiceTransition(requesting, { type: 'granted' });
    assert.deepEqual(connected, { status: VoiceStatus.CONNECTED, muted: false });
    assert.equal(voiceTransition(connected, { type: 'mute' }).muted, true);
    assert.equal(voiceTransition(connected, { type: 'leave' }).status, VoiceStatus.OFF);
    const denied = voiceTransition(requesting, { type: 'denied', message: 'blocked' });
    assert.deepEqual(denied, { status: VoiceStatus.DENIED, message: 'blocked' });
    assert.equal(voiceTransition(denied, { type: 'join' }).status, VoiceStatus.REQUESTING);
    assert.equal(voiceTransition(requesting, { type: 'leave' }).status, VoiceStatus.OFF);
});

test('voiceTransition: rejected transitions keep the state', () => {
    assert.equal(voiceTransition(off, { type: 'granted' }), off);
    assert.equal(voiceTransition(off, { type: 'mute' }), off);
    const connected = { status: VoiceStatus.CONNECTED, muted: false };
    assert.equal(voiceTransition(connected, { type: 'join' }), connected);
});

test('isSpeaking ignores silence and hears a loud signal', () => {
    assert.equal(isSpeaking(new Uint8Array(512).fill(128)), false);
    const loud = new Uint8Array(512).map((_, i) => (i % 2 ? 160 : 96));
    assert.equal(isSpeaking(loud), true);
});
