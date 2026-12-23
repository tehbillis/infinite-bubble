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

test('the first tutorial sky: one colour, at the two ends of the top row', () => {
  const lv = baked.Levels.practice();
  const cells = lv.board.cells();
  assert.equal(JSON.stringify(cells.map(([r, c]) => [r, c])), '[[0,0],[0,1],[0,2],[0,9],[0,10]]');
  assert.deepEqual([...new Set(cells.map(([, , o]) => o.color))], [0], 'one colour, and casts come in it');
  assert.deepEqual([lv.board.group(0, 0).length, lv.board.group(0, 10).length], [3, 2]);
  assert.equal(lv.n, 1, 'the game shows how to cast');
});

// Each tutorial sky, played with its own orbs (queue) and the best aim: what
// it teaches happens, and there are casts to spare.
test('the tutorial skies play out as planned', () => {
  const { Levels, Solver, Scoring, GRID, U } = baked;
  const play = (step, great = 0) => {
    const lv = Levels.practice(step, { great }), board = lv.board, queue = [...lv.queue];
    const casts = [];
    let combo = {}, score = 0;
    while (!board.isEmpty() && casts.length < lv.shots) {
      const color = queue.length ? queue.shift() : Solver.pickColor(board, lv, U.rng(casts.length + 1), 0);
      let best = null;
      for (let i = 0; i < 120; i++) {
        const tr = board.trace(GRID.W / 2, Solver.shooterY, 0.14 + (Math.PI - 0.28) * (i / 119), 0);
        if (!tr.cell) continue;
        const v = Solver.evaluate(board, tr.cell, color);
        if (!best || Solver.moveValue(v) > Solver.moveValue(best.v)) best = { cell: tr.cell, v };
      }
      const res = Solver.resolve(board, best.cell, color);
      combo = Scoring.step(combo, res.popped + res.dropped > 0);
      score += Scoring.pay({ popped: res.popped, dropped: res.dropped, combo: combo.combo }).total;
      casts.push({ popped: res.popped, dropped: res.dropped, combo: combo.combo });
    }
    return { lv, casts, score, won: board.isEmpty() };
  };
  const sky = [1, 2, 3, 4, 5].map(step => play(step));
  assert.deepEqual(sky.map(x => x.won), [true, true, true, true, true]);
  assert.deepEqual(sky.map(x => x.casts.length), [2, 2, 1, 4, 2], 'the fewest casts each takes');
  for (const x of sky) assert.ok(x.lv.shots >= x.casts.length + 4, `${x.lv.title}: casts to spare`);
  // 2: the orb held and the one waiting are the two colours in the sky.
  assert.deepEqual([...sky[1].lv.queue].sort(), [0, 1]);
  assert.equal(sky[1].lv.teachSwap, true);
  // 3: one cast pops the two holding it all up, and the rest falls, golden orb and all.
  assert.deepEqual(sky[2].casts[0], { popped: 3, dropped: 8, combo: 1 });
  assert.equal(Levels.practice(3).board.count(o => o.kind === 'star'), 1);
  assert.deepEqual([...Levels.practice(3, { great: 5 }).board.cells().map(([, , o]) => o.token || 0).filter(Boolean)], [1, 5]);
  // 4: the combo climbs with each cast.
  assert.deepEqual(sky[3].casts.map(c => c.combo), [1, 2, 3, 4]);
  // 5: no misses is three stars, casts to spare and all; one miss is two.
  const lv5 = sky[4].lv, [, s2, s3] = lv5.starScores, left = n => (lv5.shots - n) * Scoring.CAST_LEFT;
  assert.equal(lv5.cashIn, true);
  assert.ok(sky[4].score + left(2) >= s3, 'no misses: three stars');
  const oneMiss = 2 * Scoring.pay({ popped: 3, combo: 1 }).total + left(3);
  assert.ok(oneMiss >= s2 && oneMiss < s3, 'one miss: two stars');
});

test('the lesson skies play out as planned: threading the gap, and freeing two familiars', () => {
  const { Levels, Solver, GRID } = baked;
  // Skill shots: on any screen, some line slips through the gap, pops the two
  // at the top and brings the whole sky down; nothing else pops at all.
  for (const y of [640, Solver.shooterY, 760, 840]) {
    const lv = Levels.lessonSky('skill');
    assert.equal(lv.skillAssist, true);
    let threads = 0;
    for (let i = 0; i <= 3000; i++) {
      const a = 0.13 + (Math.PI - 0.26) * (i / 3000), b = lv.board.clone();
      const tr = b.trace(GRID.W / 2, y, a, 0);
      if (!tr.cell) continue;
      const res = Solver.resolve(b, tr.cell, lv.queue[0]);
      if (!res.popped) continue;
      assert.ok(tr.slips.length, `shooter at ${y}: a pop at ${a.toFixed(3)} without a skill shot`);
      assert.ok(b.isEmpty(), `shooter at ${y}: the sky comes down`);
      threads++;
    }
    assert.ok(threads > 0, `shooter at ${y}: a line through the gap`);
  }
  // Familiars: one cast for each pair, and both go home.
  const lv = Levels.lessonSky('rescue'), board = lv.board;
  assert.deepEqual([lv.objective, lv.spirits, ...lv.queue], ['rescue', 2, 0, 1]);
  let freed = 0;
  for (const color of lv.queue) {
    let best = null;
    for (let i = 0; i < 120; i++) {
      const tr = board.trace(GRID.W / 2, Solver.shooterY, 0.14 + (Math.PI - 0.28) * (i / 119), 0);
      if (!tr.cell) continue;
      const v = Solver.evaluate(board, tr.cell, color);
      if (!best || Solver.moveValue(v) > Solver.moveValue(best.v)) best = { cell: tr.cell, v };
    }
    freed += Solver.resolve(board, best.cell, color).spirits;
  }
  assert.equal(freed, 2);
  assert.equal(board.count(o => o.kind === 'spirit'), 0);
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

test('a Star Forge sky with Clear all never has familiars, and a tall sky always does', () => {
  const { Levels } = baked;
  for (const difficulty of ['mystic', 'wicked', 'nightmare']) {
    for (let i = 0; i < 12; i++) {
      const code = `CLR${difficulty[0]}${i}`.toUpperCase();
      for (const layout of ['any', 'static']) {
        const lvl = Levels.generate(Levels.forge({ difficulty, layout, objective: 'clear', code }), { calibrate: false });
        assert.equal(lvl.layout, 'static', `${difficulty} ${code} ${layout}: a still sky`);
        assert.equal(lvl.objective, 'clear', `${difficulty} ${code} ${layout}: clear all`);
        assert.equal(lvl.board.count(o => o.kind === 'spirit'), 0, `${difficulty} ${code} ${layout}: no familiars`);
      }
      const tall = Levels.generate(Levels.forge({ difficulty, layout: 'reveal', objective: 'any', code }), { calibrate: false });
      assert.ok(tall.objective === 'rescue' && tall.spirits > 0, `${difficulty} ${code}: a tall sky has familiars`);
    }
  }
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
