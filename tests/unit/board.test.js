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

test('every orb popped beside a cauldron adds to its brew, and it boils over once, at three', () => {
  const b = new Board(0);
  b.set(2, 3, { kind: 'cauldron', color: -1, charge: 0 });
  const near = plain(b.neighbors(2, 3));
  assert.equal(near.length, 6);
  // One cast popping two orbs beside it (and one further off) adds two.
  let out = b.reactAround([...near.slice(0, 2), [5, 5]]);
  assert.equal(b.get(2, 3).charge, 2);
  assert.deepEqual(plain(out.overflow), []);
  // The third boils it over; more in the same cast don't count it twice.
  out = b.reactAround(near.slice(2));
  assert.deepEqual(plain(out.overflow), [[2, 3]]);
  assert.equal(b.get(2, 3).charge, 3);
  assert.deepEqual(plain(b.reactAround(near).overflow), [], 'a full cauldron boils over only once');
});

test('a cauldron with brew in it tips over when it falls or is blasted; an empty one does not', () => {
  const b = new Board(0);
  b.set(1, 1, { kind: 'cauldron', color: -1, charge: 0 });
  b.set(1, 4, { kind: 'cauldron', color: -1, charge: 2 });
  b.set(1, 6, orb(1));
  assert.deepEqual(plain(b.brewing([[1, 1], [1, 4], [1, 6], [3, 3]])), [[1, 4]]);
});

// Lay out a sky from strings: S stone, W wanderer, digits plain orbs.
function sky(lines) {
  const b = new Board(0);
  lines.forEach((line, r) => [...line].forEach((ch, c) => {
    if (ch === 'S') b.set(r, c, { kind: 'stone', color: -1 });
    else if (ch === 'W') b.set(r, c, orb(1, { wander: true }));
    else if (ch !== '.') b.set(r, c, orb(+ch));
  }));
  return b;
}
const hexSteps = (b, [r, c], to) => { // moves from (r, c) to `to`, through any cell
  let ring = [[r, c]], seen = new Set([r * 64 + c]);
  for (let s = 0; s < 10; s++) {
    if (ring.some(([a, d]) => a === to[0] && d === to[1])) return s;
    ring = ring.flatMap(([a, d]) => b.neighbors(a, d)).filter(([a, d]) => !seen.has(a * 64 + d) && seen.add(a * 64 + d));
  }
  return Infinity;
};

test('a wandering orb flies up to three cells to a spot that leaves nothing hanging', () => {
  // The wanderer at (1,5) hangs from (0,5) and holds up (2,5).
  const far = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    const b = sky(['.....3', '.....W', '.....3']);
    const out = b.endOfCast(U.rng(seed), [1, 3]);
    assert.equal(out.hops.length, 1, `seed ${seed}`);
    const [[from, to, trade]] = plain(out.hops);
    assert.ok(!trade);
    assert.deepEqual(from, [1, 5]);
    assert.ok(b.get(to[0], to[1]).wander);
    assert.deepEqual(plain(out.loose), [], `seed ${seed}`);
    assert.equal(b.floating().length, 0);
    const steps = hexSteps(b, from, to);
    assert.ok(steps >= 1 && steps <= 3, `seed ${seed}: ${steps}`);
    assert.ok(to[0] <= 2, 'never below the lowest row');
  }
  // With room to roam, it often goes farther than one cell.
  for (let seed = 1; seed <= 60; seed++) {
    const b = sky(['33333333333', '33.33W333.3', '3.......3']);
    const [[from, to]] = plain(b.endOfCast(U.rng(seed), [1, 3]).hops);
    far.add(hexSteps(b, from, to));
    assert.equal(b.floating().length, 0);
  }
  assert.ok(far.has(2) && far.has(3), [...far].join());
});

test('a boxed-in wandering orb trades places with a plain orb', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const b = sky(['22222222222', '2222W222222']);
    const out = b.endOfCast(U.rng(seed), [1, 2]);
    const [[from, to, trade]] = plain(out.hops);
    assert.equal(trade, true);
    assert.ok(b.get(to[0], to[1]).wander);
    assert.equal(b.get(from[0], from[1]).color, 2);
    assert.equal(b.count(), 21);
    assert.deepEqual(plain(out.loose), []);
  }
});

test('with no safe spot and nothing to trade, a wandering orb moves anyway and shakes orbs loose', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const b = sky(['....SSSS', '..S.SSSS', '..SS.SSS', '..SSW.SS', '..SS.S.S']);
    assert.equal(b.floating().length, 0);
    const out = b.endOfCast(U.rng(seed), [1]);
    assert.equal(out.hops.length, 1);
    assert.deepEqual(plain(out.loose), [[4, 5]], `seed ${seed}`); // the fewest it can drop
  }
});

test('orbs one wanderer shook loose don\'t stop a later one finding a safe spot', () => {
  let checked = 0;
  for (let seed = 1; seed <= 30; seed++) {
    // The first wanderer, walled in by tombstones, can only shake (4,5) loose;
    // the second, at (4,10), is far from it with room to land.
    const b = sky(['....SSSS.3.', '..S.SSSS.3.', '..SS.SSS.3.', '..SSW.SS.3.', '..SS.S.S..W']);
    const out = b.endOfCast(U.rng(seed), [1, 3]);
    if (!out.loose.length) continue;
    checked++;
    const second = plain(out.hops).find(([from]) => from[0] === 4 && from[1] === 10);
    assert.ok(second && !second[2], `seed ${seed}: lands rather than trades`);
    assert.deepEqual(plain(out.loose), [[4, 5]], `seed ${seed}: nothing more falls`);
  }
  assert.ok(checked > 10, `${checked}`);
});

test('a trade names the orb traded with, even when two wanderers trade with the same one', () => {
  const b = sky(['SSSSSSSSSSS', 'SSSSW2WSSSS', 'SSSSSSSSSSS']);
  const mate = b.get(1, 5);
  const out = b.endOfCast(U.rng(1), [1, 2]);
  assert.equal(out.hops.length, 2);
  for (const hop of out.hops) { assert.equal(hop[2], true); assert.equal(hop[3], mate); }
  assert.equal(b.get(1, 6), mate, 'it ends where the second wanderer started');
  assert.ok(b.get(1, 4).wander && b.get(1, 5).wander);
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

// Nightshade walled in by blockers and familiars, with plain orbs elsewhere.
function walledIn() {
  const b = new Board(0);
  b.set(0, 0, orb(1)); b.set(0, 1, orb(2)); b.set(0, 2, orb(1));
  b.set(0, 5, { kind: 'stone', color: -1 });
  b.set(1, 4, { kind: 'stone', color: -1 });
  b.set(1, 5, { kind: 'shade', color: -1 });
  b.set(2, 4, { kind: 'spirit', color: -1 });
  b.set(2, 5, { kind: 'spirit', color: -1 });
  b.set(1, 6, { kind: 'stone', color: -1 });
  b.set(0, 6, { kind: 'stone', color: -1 });
  return b;
}

test('walled in, nightshade flowers after one cast, then blooms into an orb anywhere after the next', () => {
  const b = walledIn();
  const first = b.endOfCast(U.rng(1), [1, 2]);
  assert.deepEqual(plain(first.spread), []);
  assert.deepEqual(plain(first.budded), [[1, 5]]);
  assert.equal(b.get(1, 5).flower, true);
  const second = b.endOfCast(U.rng(2), [1, 2]);
  assert.equal(second.bloomed.length, 1);
  const [from, [tr, tc]] = plain(second.bloomed[0]);
  assert.deepEqual(from, [1, 5]);
  assert.equal(tr, 0, 'the seed lands on one of the plain orbs, far away');
  assert.equal(b.get(tr, tc).kind, 'shade');
  assert.equal(b.get(1, 5).flower, false, 'the flower is spent');
  assert.equal(b.count(o => o.kind === 'shade'), 2);
});

test('a flower closes again if the nightshade can spread the usual way', () => {
  const b = walledIn();
  b.endOfCast(U.rng(1), [1, 2]);
  b.set(1, 4, orb(2)); // a plain orb opens up beside it
  const out = b.endOfCast(U.rng(1), [1, 2]);
  assert.deepEqual(plain(out.spread), [[1, 4]]);
  assert.deepEqual(plain(out.bloomed), []);
  assert.equal(b.get(1, 5).flower, false);
});
