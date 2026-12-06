'use strict';
// The Wheel of the Year calendar, the moon and the sun's signs (js/seasons.js),
// and festival progress in saves (js/storage.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../../tools/load');

function game() {
  const mem = new Map();
  const localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } };
  return load(['util.js', 'seasons.js', 'storage.js'], { globals: { localStorage } });
}
const day = (y, m, d) => new Date(y, m - 1, d, 12);

test('each sabbat runs as a festival around its date, and Yule runs across the new year', () => {
  const { Seasons } = game();
  const at = (y, m, d) => Seasons.current(day(y, m, d))?.key ?? null;
  assert.equal(at(2026, 12, 6), 'yule-2026');
  assert.equal(at(2026, 12, 21), 'yule-2026');
  assert.equal(at(2027, 1, 1), 'yule-2026', 'the twelve days of Yule end on New Year’s Day');
  assert.equal(at(2027, 1, 10), null);
  assert.equal(at(2027, 2, 1), 'imbolc-2027');
  assert.equal(at(2027, 3, 20), 'ostara-2027');
  assert.equal(at(2027, 5, 1), 'beltane-2027');
  assert.equal(at(2027, 6, 21), 'litha-2027');
  assert.equal(at(2027, 8, 1), 'lughnasadh-2027');
  assert.equal(at(2027, 9, 22), 'mabon-2027');
  assert.equal(at(2026, 10, 31), 'samhain-2026');
});

test('no two festivals overlap, and the next one is always found', () => {
  const { Seasons } = game();
  for (let t = day(2026, 1, 1); t < day(2028, 1, 1); t = new Date(t.getTime() + 86400000)) {
    const cur = Seasons.current(t);
    const nx = Seasons.next(t);
    assert.ok(nx.daysUntil >= 1, `${t.toDateString()}: next festival`);
    if (cur) assert.ok(cur.daysLeft >= 1 && cur.daysLeft <= cur.lead + cur.tail + 1, `${t.toDateString()}: ${cur.daysLeft} days left`);
  }
  const yule = Seasons.byId('yule');
  assert.equal(Seasons.upcoming(yule, day(2027, 1, 5)).key, 'yule-2027', 'a festival already over comes round next year');
});

test('the moon is full on known full-moon dates and new on known new-moon dates', () => {
  const { Seasons } = game();
  for (const t of [Date.UTC(2025, 0, 13, 22, 27), Date.UTC(2024, 11, 15, 9, 2)]) {
    const p = Seasons.moonPhase(new Date(t));
    assert.ok(Math.abs(p - 0.5) < 0.03, `full moon phase ${p}`);
    assert.ok(Seasons.esbat(new Date(t)), 'an esbat on the night of a full moon');
  }
  const p = Seasons.moonPhase(new Date(Date.UTC(2025, 0, 29, 12, 36)));
  assert.ok(p < 0.03 || p > 0.97, `new moon phase ${p}`);
  assert.equal(Seasons.esbat(new Date(Date.UTC(2025, 0, 29, 12, 36))), null);
});

test('the sun’s sign changes on the usual dates', () => {
  const { Seasons } = game();
  assert.equal(Seasons.sunSign(day(2026, 12, 6)), 'sagittarius');
  assert.equal(Seasons.sunSign(day(2026, 12, 22)), 'capricorn');
  assert.equal(Seasons.sunSign(day(2027, 1, 5)), 'capricorn');
  assert.equal(Seasons.sunSign(day(2027, 1, 20)), 'aquarius');
  assert.equal(Seasons.sunSign(day(2027, 3, 21)), 'aries');
  assert.ok(Seasons.skyBonuses('sagittarius', day(2026, 12, 6)).some(b => b.icon === '☀️'), 'your season');
});

test('festival collectibles reach track rewards in order, and the last keeps the theme', () => {
  const { Store, Seasons, FESTIVAL_TRACK } = game();
  const p = Store.newPlayer('Ada', 'leo');
  const fest = Seasons.current(day(2026, 12, 6));
  assert.equal(Store.addTokens(p, fest, FESTIVAL_TRACK[0].at - 1).length, 0);
  assert.equal(Store.addTokens(p, fest, 1).length, 1);
  const rest = Store.addTokens(p, fest, 1000);
  assert.equal(rest.length, FESTIVAL_TRACK.length - 1, 'every remaining step, once each');
  assert.ok(p.themesOwned.includes('yule'));
  assert.equal(Store.addTokens(p, fest, 50).length, 0, 'nothing past the end of the track');
  const next = Seasons.current(day(2027, 12, 6));
  assert.equal(Store.festival(p, next).tokens, 0, 'next year’s Yule starts afresh');
});

test('a festival theme is open while its festival runs, and only kept ones after', () => {
  const { Store, Seasons } = game();
  const p = Store.newPlayer('Ada', 'leo');
  const yule = { id: 'yule', festival: 'yule' }, samhain = { id: 'samhain', festival: 'samhain' };
  const during = Seasons.current(day(2026, 12, 10)), after = Seasons.current(day(2027, 1, 10));
  assert.equal(Store.themeAvailable(p, { id: 'zodiac' }, after), true);
  assert.equal(Store.themeAvailable(p, yule, during), true);
  assert.equal(Store.themeAvailable(p, samhain, during), false);
  assert.equal(Store.themeAvailable(p, yule, after), false);
  p.themesOwned.push('yule');
  assert.equal(Store.themeAvailable(p, yule, after), true);
});
