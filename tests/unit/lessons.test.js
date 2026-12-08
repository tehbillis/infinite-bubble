'use strict';
// When each part of the game is introduced (js/lessons.js), for a new player
// and for one who was already far along when lessons came.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, LOGIC } = require('../../tools/load');

function game() {
  const mem = new Map();
  const localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } };
  return load([...LOGIC, 'storage.js', 'lessons.js'], { globals: { localStorage } });
}

// A player who wins every level from 1 to `last`: the level each lesson showed on.
function playThrough(g, p, last) {
  const shown = {};
  for (let n = 1; n <= last; n++) {
    p.unlocked = n;
    p.winStreak = n - 1;
    for (const l of g.Lessons.dueAll(p, n, g.Levels.generate(g.Levels.campaign(n), { calibrate: false }))) { g.Lessons.learn(p, l); shown[l.id] = n; }
  }
  return shown;
}

test('a new player meets each powerup, with two to try, on the level it opens', () => {
  const g = game();
  const p = g.Store.newPlayer('Ada', 'leo');
  g.Lessons.migrate(p);
  const shown = playThrough(g, p, 50);
  assert.deepEqual([shown.aim, shown.swap, shown.bomb, shown.comet, shown.meter, shown.prism, shown.ball], [1, 4, 8, 17, 21, 31, 47]);
  assert.deepEqual({ ...p.powerups }, { bomb: 2, comet: 2, prism: 2, crystal: 2 });
});

test('new things arrive at least three levels apart', () => {
  const g = game();
  const p = g.Store.newPlayer('Ada', 'leo');
  g.Lessons.migrate(p);
  const at = [];
  for (let n = 1; n <= 160; n++) {
    p.unlocked = n;
    p.winStreak = n - 1;
    const ls = g.Lessons.dueAll(p, n, g.Levels.generate(g.Levels.campaign(n), { calibrate: false }));
    const h = g.Lessons.dueHome(p);
    for (const l of ls) g.Lessons.learn(p, l);
    if (h) g.Lessons.learn(p, h);
    if (ls.length || h) at.push(n);
  }
  for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 3, `levels ${at[i - 1]} and ${at[i]}`);
});

test('close pairs are met together, on one level', () => {
  const g = game();
  const p = g.Store.newPlayer('Ada', 'leo');
  g.Lessons.migrate(p);
  const shown = playThrough(g, p, 60);
  assert.deepEqual([shown.drop, shown.golden], [11, 11]);
  assert.deepEqual([shown.meter, shown.streak], [21, 21]);
  assert.deepEqual([shown.combo, shown.skill], [37, 37]);
  for (const l of g.LESSONS.filter(x => x.with)) {
    assert.ok(g.LESSONS.indexOf(l) > g.LESSONS.findIndex(x => x.id === l.with), `${l.id} comes after ${l.with}`);
  }
});

test('a lesson whose partner was met before it shows on its own', () => {
  const g = game();
  const p = g.Store.newPlayer('Ada', 'leo');
  Object.assign(p, { unlocked: 30, tips: {}, lessons: 1 });
  for (const l of g.LESSONS) if (l.id !== 'streak') p.tips[l.id] = true;
  const due = g.Lessons.dueAll(p, 30, g.Levels.generate(g.Levels.campaign(30), { calibrate: false }));
  assert.deepEqual([...due.map(l => l.id)], ['streak']);
});

test('every special orb is introduced on the first level of its constellation', () => {
  const g = game();
  const p = g.Store.newPlayer('Ada', 'leo');
  g.Lessons.migrate(p);
  const shown = playThrough(g, p, 150);
  const ids = { lock: 'locks' };
  for (const o of g.OBSTACLES) assert.equal(shown[ids[o.id] || o.id], o.from, `${o.id} lesson`);
  const missed = [...g.LESSONS.filter(l => !l.open && !shown[l.id]).map(l => l.id)];
  assert.deepEqual(missed, [], 'every level lesson has been shown by level 150');
});

test('every lesson has a picture', () => {
  const g = game();
  assert.deepEqual([...g.LESSONS.filter(l => !g.SCENES[l.id]).map(l => l.id)], []);
});

test('a player already far along knows what they have passed, and still meets new special orbs', () => {
  const g = game();
  const p = g.Store.newPlayer('Ada', 'leo');
  Object.assign(p, { unlocked: 101, tips: { rescue: true, reveal: true, stones: true, descend: true, crystal: true, locks: true } });
  p.powerups = { bomb: 1 };
  g.Lessons.migrate(p);
  for (const id of ['aim', 'bomb', 'comet', 'prism', 'ball', 'meter', 'streak', 'festivals', 'forge']) assert.ok(p.tips[id], id);
  assert.equal(p.powerups.bomb, 1, 'no gifts for what they had already');
  assert.equal(g.Lessons.due(p, 101, g.Levels.generate(g.Levels.campaign(101), { calibrate: false })).id, 'cauldron');
  assert.equal(g.Lessons.dueHome(p), null);
});
