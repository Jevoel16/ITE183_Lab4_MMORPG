'use strict';

const test   = require('node:test');
const assert = require('node:assert/strict');
const { parseCssColor, arcPoints, dashPolyline, strokeTriangles } = require('../public/js/gl2d.js');

const near = (a, b) => Math.abs(a - b) < 1e-6;

test('parseCssColor reads hex, rgb and rgba strings', () => {
    assert.deepEqual(parseCssColor('#fff'), [1, 1, 1, 1]);
    assert.deepEqual(parseCssColor('#ff0000'), [1, 0, 0, 1]);
    assert.deepEqual(parseCssColor('rgb(255, 0, 255)'), [1, 0, 1, 1]);
    assert.deepEqual(parseCssColor('rgba(0,0,0,0.6)'), [0, 0, 0, 0.6]);
});

test('parseCssColor leaves named colours to the browser', () => {
    assert.equal(parseCssColor('red'), null);
});

test('arcPoints closes a full circle on its start point', () => {
    const points = arcPoints(10, 20, 5, 5, 0, 0, Math.PI * 2, false);
    const [first, last] = [points[0], points[points.length - 1]];
    assert.ok(near(first[0], 15) && near(first[1], 20));
    assert.ok(near(last[0], first[0]) && near(last[1], first[1]));
});

test('arcPoints squashes an ellipse by its radii', () => {
    const points = arcPoints(0, 0, 40, 10, 0, 0, Math.PI * 2, false);
    const maxY = Math.max(...points.map(p => p[1]));
    const maxX = Math.max(...points.map(p => p[0]));
    assert.ok(near(maxX, 40));
    assert.ok(maxY <= 10 + 1e-6 && maxY > 9.9);
});

test('dashPolyline splits a line into on/off pieces', () => {
    const pieces = dashPolyline([[0, 0], [20, 0]], [5, 5]);
    assert.equal(pieces.length, 2);
    assert.deepEqual(pieces[0], [[0, 0], [5, 0]]);
    assert.deepEqual(pieces[1], [[10, 0], [15, 0]]);
});

test('dashPolyline without a pattern returns the whole line', () => {
    const line = [[0, 0], [3, 4]];
    assert.deepEqual(dashPolyline(line, []), [line]);
});

test('strokeTriangles builds a quad of the line width', () => {
    const xy = strokeTriangles([[0, 0], [10, 0]], 4);
    assert.equal(xy.length, 12);
    const ys = xy.filter((_, i) => i % 2 === 1);
    assert.equal(Math.max(...ys), 2);
    assert.equal(Math.min(...ys), -2);
});
