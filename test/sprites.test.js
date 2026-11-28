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
