'use strict';
// The game's icons (js/icons.js): every emoji the interface turns into an
// icon has art, and the README's icons are the game's own, up to date.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load } = require('../../tools/load');
const { readmeIcon, readmeIconNames, context } = require('../../tools/readme-icons');

const ROOT = path.join(__dirname, '..', '..');

test('every emoji drawn as an icon has art', () => {
  const { ICON_SET, ICON_EMOJI } = load(['icons.js']);
  for (const [emoji, name] of Object.entries(ICON_EMOJI)) assert.ok(ICON_SET[name.split(' ')[0]], `${emoji} → ${name}`);
});

test("the README's icons are the game's own art (node tools/readme-icons.js writes them)", () => {
  const ctx = context();
  const names = readmeIconNames(fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8'));
  assert.ok(names.length > 20);
  for (const n of names) {
    assert.ok(ctx.ICON_SET[n], `${n} is one of the game's icons`);
    const file = path.join(ROOT, '.github', 'media', 'icons', `${n}.svg`);
    assert.ok(fs.existsSync(file), `${n}.svg exists`);
    assert.equal(fs.readFileSync(file, 'utf8'), readmeIcon(n, ctx), `${n}.svg is up to date`);
  }
});

test('the special orbs of the Star Forge and the README have their own icons', () => {
  const { ICON_SET } = load(['icons.js']);
  for (const n of ['shell', 'wreath', 'veil', 'shift', 'hourglass', 'hex', 'cauldron', 'lunar', 'shade', 'orbit', 'eclipse', 'runestone', 'chest', 'streak']) assert.ok(ICON_SET[n], n);
});
