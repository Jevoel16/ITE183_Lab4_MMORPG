'use strict';

const test   = require('node:test');
const assert = require('node:assert/strict');
const fs     = require('node:fs');
const path   = require('node:path');
const { STORY_PAGES, turnPage, isLastPage } = require('../public/js/story.js');

test('every story page has a title, text, alt text and a rendered illustration', () => {
    const dir = path.join(__dirname, '..', 'public', 'sprites', 'story');
    assert.equal(STORY_PAGES.length, 8);
    for (const page of STORY_PAGES) {
        assert.ok(page.title && page.alt && page.text.length > 0, page.art);
        assert.ok(fs.existsSync(path.join(dir, `${page.art}.png`)), `${page.art}.png`);
        assert.ok(fs.existsSync(path.join(dir, `${page.art}.toml`)), `${page.art}.toml`);
    }
});

test('turnPage stays inside the book', () => {
    assert.equal(turnPage(0, -1), 0);
    assert.equal(turnPage(0, 1), 1);
    assert.equal(turnPage(7, 1), 7);
    assert.equal(turnPage(3, -1), 2);
});

test('isLastPage is only true on the final page', () => {
    assert.equal(isLastPage(STORY_PAGES.length - 1), true);
    assert.equal(isLastPage(0), false);
});
