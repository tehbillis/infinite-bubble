'use strict';
// Level generation and the pre-baked calibration table (js/calibration.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, LOGIC } = require('../../tools/load');

const BAKE = 'Re-bake it with `node tools/sim.js bake 500`.';
const baked = load();
// The same code without the table: every level is calibrated by the bot.
const fresh = load(LOGIC.filter(f => f !== 'calibration.js'));

// Every new obstacle's first level, each chapter's Full Moon up to 100, and
// all of the first chapter, where most players are.
const SAMPLE = [...Array.from({ length: 30 }, (_, i) => i + 1), 40, 41, 50, 51, 60, 61, 70, 71, 80, 81, 90, 91, 100, 101, 111, 121, 131, 141, 161, 181, 201, 221];

const outcome = l => JSON.stringify({ seed: l.seed, shots: l.shots, botUsed: l.botUsed, stars: l.starScores, descendEvery: l.descendEvery });
const sky = l => JSON.stringify(l.board.rows.map(row => row.map(o => (o ? [o.kind, o.color] : 0))));

test('levels 1 to 500 all come from the baked table, so phones never wait for the bot', () => {
  const missing = [];
  for (let n = 1; n <= 500; n++) {
    if (baked.Levels.generate(baked.Levels.campaign(n), { calibrate: false }).estimated) missing.push(n);
  }
  assert.deepEqual(missing, [], `Not in js/calibration.js: ${missing.join(' ')}. ${BAKE}`);
});

// The table is only right while it agrees with the bot. A stale table gives
// players the casts and star scores of an older bot, with nothing to show it.
test('the baked table matches what the bot decides today', () => {
  const drifted = SAMPLE.filter(n => outcome(baked.Levels.generate(baked.Levels.campaign(n))) !== outcome(fresh.Levels.generate(fresh.Levels.campaign(n))));
  assert.deepEqual(drifted, [], `The bot no longer agrees with js/calibration.js on levels ${drifted.join(' ')}. ${BAKE}`);
});

test('a preview (no bot) shows the very sky that is played, re-rolls and all', () => {
  const differ = [];
  for (let n = 1; n <= 500; n++) {
    const c = baked.Levels.campaign(n);
    if (sky(baked.Levels.generate(c, { calibrate: false })) !== sky(baked.Levels.generate(c))) differ.push(n);
  }
  assert.deepEqual(differ, [], `levels ${differ.join(' ')}`);
});

test('the practice skies: one colour, at the two ends of the top row', () => {
  const lv = baked.Levels.practice();
  const cells = lv.board.cells();
  assert.equal(JSON.stringify(cells.map(([r, c]) => [r, c])), '[[0,0],[0,1],[0,2],[0,9],[0,10]]');
  assert.deepEqual([...new Set(cells.map(([, , o]) => o.color))], [0], 'one colour, and casts come in it');
  assert.deepEqual([lv.board.group(0, 0).length, lv.board.group(0, 10).length], [3, 2]);
  assert.ok(lv.shots >= 5, 'casts to spare');
  // The second: three at each end, one holding a golden orb, the other a festival's treasures (or another golden orb).
  const sky2 = o => JSON.stringify(baked.Levels.practice(2, o).board.cells().map(([r, c, x]) => [r, c, x.color, x.kind, x.token || 0]));
  assert.equal(sky2(), '[[0,0,0,"n",0],[0,1,0,"star",0],[0,2,0,"n",0],[0,8,0,"n",0],[0,9,0,"star",0],[0,10,0,"n",0]]');
  assert.equal(sky2({ great: 5 }), '[[0,0,0,"n",0],[0,1,0,"star",0],[0,2,0,"n",0],[0,8,0,"n",1],[0,9,0,"n",5],[0,10,0,"n",0]]');
});

test('a campaign level builds the same sky every time', () => {
  for (const n of [1, 37, 161]) {
    const a = load(LOGIC).Levels, b = load(LOGIC).Levels;
    assert.equal(sky(a.generate(a.campaign(n), { calibrate: false })), sky(b.generate(b.campaign(n), { calibrate: false })), `level ${n}`);
  }
});

test('a Star Forge code builds the same sky every time, and different codes differ', () => {
  const { Levels } = baked;
  const make = code => sky(Levels.generate(Levels.forge({ difficulty: 'mystic', code }), { calibrate: false }));
  assert.equal(make('K7Q2M'), make('K7Q2M'));
  assert.notEqual(make('K7Q2M'), make('ZZ9AB'));
});

test('every level allows at least 8 casts and its three-star score is above two stars', () => {
  for (const n of [1, 10, 55, 120, 260]) {
    const l = baked.Levels.generate(baked.Levels.campaign(n));
    assert.ok(l.shots >= 8, `level ${n}: ${l.shots} casts`);
    assert.ok(l.starScores[2] > l.starScores[1], `level ${n}: ${l.starScores.join('/')}`);
  }
});

test('each special orb arrives with a constellation: alone on its first level, in all ten, then mixed in later', () => {
  const { Levels, OBSTACLES, CONSTELLATION } = baked;
  for (const o of OBSTACLES) {
    const first = Levels.campaign(o.from);
    assert.deepEqual(Object.keys(first.obstacles), [o.id], `level ${o.from} has ${o.id} alone`);
    assert.equal(first.stones, false, `no tombstones on level ${o.from}`);
    for (let n = o.from; n < o.from + CONSTELLATION; n++) assert.ok(Levels.campaign(n).obstacles[o.id], `${o.id} on level ${n}`);
    const later = Array.from({ length: 60 }, (_, i) => Levels.campaign(o.from + CONSTELLATION + i));
    assert.ok(later.some(l => l.obstacles[o.id]) && later.some(l => !l.obstacles[o.id]), `${o.id} now and then after its constellation`);
  }
  for (let n = 1; n < OBSTACLES[0].from; n++) assert.deepEqual(Object.keys(Levels.campaign(n).obstacles), [], `nothing special before level ${OBSTACLES[0].from}`);
});

// Difficulty is a target pass rate per level: a sawtooth in each constellation,
// with its Full Moon the hard peak, and near-certain wins while players learn.
test('each level has a target pass rate: easy at first, rising through each constellation to the Full Moon', () => {
  const L = fresh.Levels, pass = n => L.campaign(n).pass;
  for (let n = 1; n < 10; n++) assert.ok(pass(n) >= 0.9, `level ${n} teaches`);
  for (const start of [11, 101, 201, 401]) {
    const run = Array.from({ length: 10 }, (_, i) => pass(start + i));
    for (let i = 1; i < 9; i++) assert.ok(run[i] <= run[i - 1], `levels ${start}-${start + 8} get harder`);
    assert.ok(run[9] < run[8], `the Full Moon at ${start + 9} is the hardest of its ten`);
    assert.ok(pass(start + 10) > run[9], `and the next constellation starts easier`);
  }
  assert.ok(pass(200) < pass(20), 'later Full Moons are harder than early ones');
  const forge = d => L.forge({ difficulty: d, code: 'ABCDE', layout: 'any', objective: 'any' }).pass;
  assert.ok(forge('gentle') > forge('mystic') && forge('mystic') > forge('wicked') && forge('wicked') > forge('nightmare'));
});
