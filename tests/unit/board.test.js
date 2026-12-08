'use strict';
// The hex grid: neighbours, matching, falling, end-of-cast rules.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../../tools/load');

const { Board, U } = load(['util.js', 'board.js']);

// Values made inside the game's context have that context's Array and Object,
// which strict deep-equality treats as different types: compare plain copies.
const plain = v => JSON.parse(JSON.stringify(v));
const orb = (color, extra = {}) => ({ kind: 'n', color, ...extra });
const sorted = cells => plain(cells).sort((a, b) => a[0] - b[0] || a[1] - b[1]);

test('neighbours are mutual, and an inner cell has six', () => {
  for (const parity of [0, 1]) {
    const b = new Board(parity);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < b.rowLen(r); c++) {
        const near = plain(b.neighbors(r, c));
        assert.ok(near.length <= 6);
        if (r > 0 && c > 0 && c < b.rowLen(r) - 1) assert.equal(near.length, 6, `inner cell ${r},${c} (parity ${parity})`);
        for (const [nr, nc] of near) {
          assert.ok(plain(b.neighbors(nr, nc)).some(([a, d]) => a === r && d === c), `${r},${c} -> ${nr},${nc} is one-way`);
        }
      }
    }
  }
});

test('a group is the connected orbs of one colour, without locked or shelled orbs', () => {
  const b = new Board(0);
  b.set(0, 0, orb(1)); b.set(0, 1, orb(1)); b.set(0, 2, orb(1)); b.set(0, 3, orb(2));
  assert.deepEqual(sorted(b.group(0, 0)), [[0, 0], [0, 1], [0, 2]]);

  b.get(0, 1).lock = 1; // thorns
  assert.deepEqual(sorted(b.group(0, 0)), [[0, 0]]);
  assert.deepEqual(plain(b.group(0, 1)), [], 'a locked orb cannot start a match');

  b.get(0, 1).lock = 0;
  b.get(0, 2).crystal = 1; // shell
  assert.deepEqual(sorted(b.group(0, 0)), [[0, 0], [0, 1]]);
});

test('floating lists exactly the orbs cut off from the ceiling', () => {
  const b = new Board(0);
  // A chain hanging from the ceiling: (0,5) -> (1,5) -> (2,5) -> (3,5), plus a lone ceiling orb.
  for (const [r, c] of [[0, 5], [1, 5], [2, 5], [3, 5], [0, 0]]) b.set(r, c, orb(1));
  assert.deepEqual(plain(b.floating()), []);
  b.remove([[1, 5]]);
  assert.deepEqual(sorted(b.floating()), [[2, 5], [3, 5]]);
});

// Regression: the loop that tried a wandering orb's options counted against a
// list it was shrinking, so it gave up after about half of them.
test('a wandering orb tries every empty neighbour before giving up', () => {
  // The wanderer at (1,5) hangs from (0,5) and holds up (2,5). Of its four
  // empty neighbours, only (1,4) keeps everything attached.
  for (let seed = 1; seed <= 40; seed++) {
    const b = new Board(0);
    b.set(0, 5, orb(1));
    b.set(1, 5, orb(2, { wander: true }));
    b.set(2, 5, orb(3));
    assert.deepEqual(plain(b.wander(U.rng(seed))), [[[1, 5], [1, 4]]], `seed ${seed}`);
  }
});

test('an hourglass that runs out turns to stone and loses every special', () => {
  const b = new Board(0);
  b.set(0, 0, orb(2, { timer: 1, lock: 1, crystal: 1, veil: true, hex: true, shift: true, sun: true }));
  const out = b.endOfCast(U.rng(1), [2]);
  assert.deepEqual(plain(out.petrified), [[0, 0]]);
  const o = b.get(0, 0);
  assert.equal(o.kind, 'stone');
  assert.equal(o.color, -1);
  assert.deepEqual([o.lock, o.crystal, o.veil, o.hex, o.shift, o.sun, o.timer], [0, 0, false, false, false, false, 0]);
});

test('a cloned board shares no orbs with the original', () => {
  const b = new Board(0);
  b.set(0, 0, orb(1));
  const copy = b.clone();
  copy.get(0, 0).color = 4;
  assert.equal(b.get(0, 0).color, 1);
});

// ---- Shots: skill shots and the comet's one bounce ----
const { GRID } = load(['util.js', 'board.js']);

test('a skill shot squeezes between two orbs that don\'t touch, through a gap narrower than an orb', () => {
  const b = new Board(0);
  b.set(2, 2, orb(1)); b.set(3, 3, orb(2)); // √3 orbs apart: their two shared neighbours are empty
  const [ax, ay, bx, by] = [b.x(2, 2), b.y(2), b.x(3, 3), b.y(3)];
  assert.ok(Math.abs(Math.hypot(bx - ax, by - ay) - Math.sqrt(3) * GRID.D) < 1e-9);
  // Cast square across the gap, through its middle, from below.
  const mx = (ax + bx) / 2, my = (ay + by) / 2, a = Math.PI / 3; // the gap runs at -30°
  const res = b.trace(mx - Math.cos(a) * 150, my + Math.sin(a) * 150, a, 0);
  assert.equal(res.slips.length, 1, 'one gap squeezed through');
  assert.equal(res.cell[0], 0, 'and on to the ceiling');
});

test('two orbs that touch always stop a shot, however dead centre it is', () => {
  const b = new Board(0);
  b.set(2, 2, orb(1)); b.set(2, 3, orb(1));
  const x = (b.x(2, 2) + b.x(2, 3)) / 2;
  const res = b.trace(x, 600, Math.PI / 2, 0);
  assert.equal(res.slips.length, 0);
  assert.ok(res.cell[0] >= 3, `it lands below them (row ${res.cell[0]})`);
});

test('a gap a whole orb wide is no skill shot', () => {
  const b = new Board(0);
  b.set(2, 1, orb(1)); b.set(2, 3, orb(1)); // the cell between them is empty
  const res = b.trace(b.x(2, 2), 600, Math.PI / 2, 0);
  assert.equal(res.slips.length, 0);
  assert.equal(res.cell[0], 0);
});

test('a comet bounces off one wall and burns out at the next', () => {
  const b = new Board(0);
  b.set(0, 0, orb(1));
  const low = 0.35; // cast low to the right
  const once = b.trace(GRID.W / 2, 600, low, 0, { pierce: true, walls: 1 });
  assert.equal(once.burnout, true);
  assert.equal(once.cell, null);
  const end = once.points[once.points.length - 1];
  assert.equal(end.x, GRID.R, 'it ends against the left wall, after bouncing off the right');
  assert.ok(end.y > GRID.D * 4, 'well below the top');
  assert.equal(once.points.filter(p => p.x === GRID.W - GRID.R).length, 1, 'one bounce');
  const free = b.trace(GRID.W / 2, 600, low, 0, { pierce: true });
  assert.ok(!free.burnout && free.points.length > 4, 'without the cap it zigzags up to the top');
});

// ---- Nightshade: one orb every cast; a pop withers only what it touches ----
// A row of orbs with nightshade in the middle of the top row.
function shadeRow() {
  const b = new Board(0);
  for (let c = 0; c < 11; c++) b.set(0, c, c === 5 ? { kind: 'shade', color: -1 } : orb(c % 3));
  for (let c = 0; c < 10; c++) b.set(1, c, orb((c + 1) % 3));
  return b;
}
const shadeCount = b => b.count(o => o.kind === 'shade');

test('nightshade spreads into one orb beside it after every cast', () => {
  const b = shadeRow();
  for (let cast = 1; cast <= 4; cast++) {
    const out = b.endOfCast(U.rng(cast), [0, 1, 2]);
    assert.equal(out.spread.length, 1, `cast ${cast}`);
    const [r, c] = out.spread[0];
    assert.ok(b.neighbors(r, c).some(([a, d]) => b.get(a, d)?.kind === 'shade'), 'the new nightshade touches the patch');
    assert.equal(shadeCount(b), 1 + cast);
  }
});

test('a pop withers only the nightshade beside it, and does not stop the spread', () => {
  const b = shadeRow();
  for (const c of [4, 6]) Board.become(b.get(0, c), 'shade'); // a patch of three on the top row
  const re = b.reactAround([[0, 3]]); // beside (0, 4) only
  assert.deepEqual(sorted(re.withered), [[0, 4]]);
  b.remove(re.withered);
  assert.equal(b.endOfCast(U.rng(1), [0, 1, 2]).spread.length, 1, 'it still spreads that cast');
});
