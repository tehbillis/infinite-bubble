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

test('the combo multiplier grows by a quarter from the second popping cast', () => {
  assert.equal(Scoring.combo(0), 1);
  assert.equal(Scoring.combo(1), 1);
  assert.equal(Scoring.combo(2), 1.25);
  assert.equal(Scoring.combo(5), 2);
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
