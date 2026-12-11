'use strict';
// The Grimoire's sigils (js/grimoire.js) and the records behind them.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../../tools/load');

function game() {
  const mem = new Map();
  const localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } };
  return load(['util.js', 'seasons.js', 'storage.js', 'grimoire.js'], { globals: { localStorage } });
}

test('every sigil has four rising goals, one per tier of the Great Work', () => {
  const { SIGILS, SIGIL_TIERS, SIGIL_GROUPS, Store } = game();
  const p = Store.newPlayer('Ada', 'leo');
  assert.equal(SIGIL_TIERS.length, 4);
  assert.equal(new Set(SIGILS.map(s => s.id)).size, SIGILS.length, 'ids are unique');
  for (const s of SIGILS) {
    assert.equal(s.goals.length, SIGIL_TIERS.length, s.id);
    assert.ok(s.goals.every((g, i) => !i || g > s.goals[i - 1]), `${s.id} goals rise`);
    assert.ok(SIGIL_GROUPS.some(g => g.id === s.group), `${s.id} has a group`);
    assert.equal(typeof s.text(s.goals[0]), 'string');
    assert.equal(s.value(p), 0, `${s.id} starts at nothing`);
  }
});

test('a tier is inscribed once, with its reward, and a first check reports what was already earned', () => {
  const { Grimoire, Store, SIGIL_TIERS } = game();
  const p = Store.newPlayer('Ada', 'leo');
  assert.equal(p.sigils, null);
  p.stats.spirits = 300; // past Lead (25) and Silver (250)
  const first = Grimoire.check(p);
  const fam = first.filter(x => x.sigil.id === 'familiars');
  assert.equal(fam.length, 2);
  assert.ok(fam.every(x => x.first));
  assert.equal(Grimoire.reward(fam), SIGIL_TIERS[0].reward + SIGIL_TIERS[1].reward);
  assert.equal(Grimoire.check(p).length, 0, 'nothing new the second time');
  p.stats.spirits = 1000;
  const gold = Grimoire.check(p);
  assert.equal(gold.length, 1);
  assert.equal(gold[0].tier, 3);
  assert.equal(gold[0].first, false);
  assert.equal(Grimoire.count(p).earned, 3);
});

test('records keep the best, even after a streak ends', () => {
  const { Grimoire, Store, SIGILS } = game();
  const p = Store.newPlayer('Ada', 'leo');
  const streak = SIGILS.find(s => s.id === 'streak');
  p.winStreak = 12;
  Grimoire.check(p);
  Store.recordLoss(p);
  assert.equal(p.winStreak, 0);
  assert.equal(Grimoire.progress(p, streak).value, 12);
  assert.equal(Grimoire.progress(p, streak).tier, 2);
});

test('Moonstruck counts each full moon once', () => {
  const { Store, Seasons } = game();
  const p = Store.newPlayer('Ada', 'leo');
  const full = new Date(Date.UTC(2025, 0, 13, 22, 27));
  const nextFull = new Date(Date.UTC(2025, 1, 12, 13, 53));
  assert.equal(Store.noteFullMoon(p, full), true);
  assert.equal(Store.noteFullMoon(p, new Date(full.getTime() + 6 * 3600000)), false, 'the same full moon');
  assert.equal(Store.noteFullMoon(p, new Date(Date.UTC(2025, 0, 20))), false, 'not a full moon');
  assert.equal(Store.noteFullMoon(p, nextFull), true);
  assert.equal(p.stats.moons, 2);
  assert.notEqual(Seasons.lunation(full), Seasons.lunation(nextFull));
});

test('the nudge points at the sigil nearest its next tier', () => {
  const { Grimoire, Store } = game();
  const p = Store.newPlayer('Ada', 'leo');
  p.stats.popped = 450; // 90% of the way to Lead
  p.stats.spirits = 5;
  const near = Grimoire.nearest(p);
  assert.equal(near.s.id, 'popped');
  assert.equal(near.pr.goal, 500);
});

test('a new tier’s stardust is owed until claimed, once, on its own sigil', () => {
  const { Grimoire, Store, SIGILS, SIGIL_TIERS } = game();
  const p = Store.newPlayer('Ada', 'leo');
  const [a, b] = SIGILS;
  const list = [{ sigil: a, tier: 1 }, { sigil: a, tier: 2 }, { sigil: b, tier: 1 }];
  Grimoire.owe(p, list);
  Grimoire.owe(p, list.slice(0, 1)); // owed once, however often it is noted
  assert.equal(Grimoire.owed(p), SIGIL_TIERS[0].reward * 2 + SIGIL_TIERS[1].reward);
  assert.equal(Grimoire.owed(p, a.id), SIGIL_TIERS[0].reward + SIGIL_TIERS[1].reward);
  assert.equal(Grimoire.owed(p, list.slice(2)), SIGIL_TIERS[0].reward);
  assert.equal(Grimoire.claim(p, a.id, 2), SIGIL_TIERS[1].reward);
  assert.equal(Grimoire.claim(p, a.id, 2), 0, 'a tier is claimed once');
  assert.equal(Grimoire.owes(p, a.id, 1), true);
  assert.equal(Grimoire.owed(p), SIGIL_TIERS[0].reward * 2);
  // Kept with the save.
  assert.deepEqual([...Store.migrate({ ...JSON.parse(JSON.stringify(p)) }).sigilsOwed], [`${a.id}:1`, `${b.id}:1`]);
});
