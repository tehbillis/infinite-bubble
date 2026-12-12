'use strict';
// Points and shot colours: rules the game and the calibration bot must share.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../../tools/load');

const { Scoring, Solver, Board, U } = load(['util.js', 'board.js', 'solver.js']);
const orb = color => ({ kind: 'n', color });

test('a cast scores 10 per pop and 30 per drop, 40 per drop from 5 drops up', () => {
  assert.equal(Scoring.cast(3, 0), 30);
  assert.equal(Scoring.cast(3, 4), 30 + 120);
  assert.equal(Scoring.cast(0, 5), 200);
});

test('the combo is its own multiplier, in whole steps up to ×5', () => {
  assert.equal(Scoring.mult(0), 1);
  assert.equal(Scoring.mult(1), 1);
  assert.equal(Scoring.mult(2), 2);
  assert.equal(Scoring.mult(5), 5);
  let c = {};
  for (let i = 0; i < 7; i++) c = Scoring.step(c, true);
  assert.deepEqual({ ...c }, { combo: 5, slipped: false }, 'it stops at ×5');
});

test('a miss costs a step, a second in a row ends the combo, and a skill shot holds it', () => {
  const after = (start, ...casts) => casts.reduce((c, [hit, skill]) => Scoring.step(c, hit, skill), start);
  const x4 = { combo: 4, slipped: false };
  assert.deepEqual({ ...after(x4, [false]) }, { combo: 3, slipped: true });
  assert.deepEqual({ ...after(x4, [false], [false]) }, { combo: 0, slipped: false });
  assert.deepEqual({ ...after(x4, [false], [true]) }, { combo: 4, slipped: false }, 'a hit after a miss climbs again');
  assert.deepEqual({ ...after(x4, [false], [true], [false]) }, { combo: 3, slipped: true }, 'misses apart cost a step each');
  assert.deepEqual({ ...after(x4, [false, true]) }, { combo: 4, slipped: false }, 'a skill shot that clears nothing holds it');
  assert.deepEqual({ ...after(x4, [false], [false, true], [false]) }, { combo: 0, slipped: false }, 'held, still one miss from the end');
  assert.deepEqual({ ...after({ combo: 1, slipped: false }, [false]) }, { combo: 0, slipped: false });
});

test('what a cast pays: the combo on every point, a skill shot doubles it, a powerup counts its orbs as drops', () => {
  assert.equal(Scoring.pay({ popped: 3, dropped: 4, combo: 3 }).total, (30 + 120) * 3);
  assert.equal(Scoring.pay({ popped: 3, combo: 2, skill: 1 }).total, 30 * 2 * 2 + 150);
  assert.equal(Scoring.pay({ popped: 3, combo: 1, spirits: 2 }).total, 30 + 200, 'familiars are not multiplied');
  // A Comet: 6 orbs hit and 2 dropped are 8 drops, 40 each (5 or more), at ×2 with no combo…
  assert.deepEqual({ ...Scoring.pay({ popped: 6, dropped: 2, combo: 1, power: true }) }, { mult: 2, popEach: 80, dropEach: 80, total: 640 });
  // …or at the combo, if it is more.
  assert.equal(Scoring.pay({ popped: 6, dropped: 2, combo: 4, power: true }).total, 8 * 40 * 4);
  assert.equal(Scoring.pay({ popped: 3, combo: 1, power: true }).total, 3 * 30 * 2, 'under 5 orbs, 30 each');
});

test('the bot values a freed familiar over drops, and a drop over a pop', () => {
  const v = (popped, dropped, spirits) => Solver.moveValue({ popped, dropped, spirits, same: 0 });
  assert.ok(v(0, 1, 0) > v(1, 0, 0));
  assert.ok(v(0, 0, 1) > v(0, 4, 0));
});

test('shots only come in colours still on the board', () => {
  const b = new Board(0);
  b.set(0, 0, orb(2)); b.set(0, 1, orb(5)); b.set(1, 0, orb(5));
  const level = { palette: [0, 1, 2, 3, 4, 5], helpfulness: 0.5 };
  const rng = U.rng(7);
  for (let i = 0; i < 200; i++) assert.ok([2, 5].includes(Solver.pickColor(b, level, rng, 0)));
});

test('a fully helpful level offers colours from the lowest rows, which the player can reach', () => {
  const b = new Board(0);
  for (let c = 0; c < 11; c++) b.set(0, c, orb(1));
  b.set(5, 3, orb(4));
  const level = { palette: [1, 4], helpfulness: 1 };
  const rng = U.rng(3);
  for (let i = 0; i < 50; i++) assert.equal(Solver.pickColor(b, level, rng, 0), 4);
});

test('with the sky empty, the colour falls back to the palette', () => {
  assert.equal(Solver.pickColor(new Board(0), { palette: [3, 6], helpfulness: 0.5 }, U.rng(1), 0), 3);
});

test('a cursed shot lands as a hex orb, unless it pops, and touching a hex orb without a pop curses the next', () => {
  const board = new Board(0);
  board.set(0, 0, { kind: 'n', color: 1, hex: true });
  board.set(0, 1, orb(2));
  board.set(0, 2, orb(2));
  // Beside the hex orb, no pop: it stays, a hex orb itself, and the next shot is hexed.
  const stays = Solver.resolve(board, [1, 0], 3, true);
  assert.equal(board.get(1, 0).hex, true, 'the cursed shot is a hex orb where it lands');
  assert.equal(stays.hexed, true);
  // Making three: it pops like any orb, curse and all.
  const pops = Solver.resolve(board, [0, 3], 2, true);
  assert.equal(pops.popped, 3);
  assert.equal(board.get(0, 3), null);
  // An ordinary shot is no hex orb.
  Solver.resolve(board, [1, 3], 0);
  assert.ok(!board.get(1, 3)?.hex);
});
