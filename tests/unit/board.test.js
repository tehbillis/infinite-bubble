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
