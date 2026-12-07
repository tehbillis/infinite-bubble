'use strict';
// Level generation and the pre-baked calibration table (js/calibration.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, LOGIC } = require('../../tools/load');

const BAKE = 'Re-bake it with `node tools/sim.js bake 300`.';
const baked = load();
// The same code without the table: every level is calibrated by the bot.
const fresh = load(LOGIC.filter(f => f !== 'calibration.js'));

// Every new obstacle's first level, each chapter's Full Moon up to 100, and
// all of the first chapter, where most players are.
const SAMPLE = [...Array.from({ length: 30 }, (_, i) => i + 1), 40, 41, 50, 51, 60, 61, 70, 71, 80, 81, 90, 91, 100, 101, 111, 121, 131, 141, 161, 181, 201, 221];

const outcome = l => JSON.stringify({ seed: l.seed, shots: l.shots, botUsed: l.botUsed, stars: l.starScores, descendEvery: l.descendEvery });
const sky = l => JSON.stringify(l.board.rows.map(row => row.map(o => (o ? [o.kind, o.color] : 0))));

test('levels 1 to 300 all come from the baked table, so phones never wait for the bot', () => {
  const missing = [];
  for (let n = 1; n <= 300; n++) {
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
