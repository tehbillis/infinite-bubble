'use strict';
// The folder deployed to the game's own address (tools/site.js): everything a
// phone asks for, and none of the repository's other files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build, list, needed } = require('../../tools/site');

test('the site holds every file the page and the service worker ask for, and nothing else', t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-site-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  build(out);
  const files = list(out);
  for (const f of needed()) assert.ok(files.includes(f), `${f} is in the site`);
  for (const f of ['index.html', 'sw.js', 'js/tuning.js', 'js/race.js', 'img/icon-maskable-512.png', '.htaccess']) assert.ok(files.includes(f), f);
  const stray = files.filter(f => /^(server|tests|tools|node_modules|\.github)\//.test(f) || /^(package|README|eslint)/.test(f) || f.endsWith('.php'));
  assert.deepEqual(stray, []);
});

test('the site is only made in a new or empty folder', t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ib-site-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  fs.writeFileSync(path.join(out, 'keep.txt'), 'mine');
  assert.throws(() => build(out), /isn't empty/);
  assert.equal(fs.readFileSync(path.join(out, 'keep.txt'), 'utf8'), 'mine');
});
