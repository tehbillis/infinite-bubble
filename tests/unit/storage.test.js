'use strict';
// Saves and lives (js/storage.js), with an in-memory localStorage.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../../tools/load');

function game() {
  const mem = new Map();
  const localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } };
  const { Store, CONFIG } = load(['util.js', 'storage.js'], { globals: { localStorage } });
  return { Store, CONFIG, mem };
}

test('a damaged save entry is skipped, and the rest of the save still loads', () => {
  const { Store, CONFIG, mem } = game();
  mem.set(CONFIG.STORAGE_KEY, JSON.stringify({ version: 1, lastPlayer: null, players: [null, 5, 'x', { sign: 'leo' }, { name: 'Ada', sign: 'leo' }] }));
  const players = Store.load().players;
  assert.equal(players.length, 1);
  assert.equal(players[0].name, 'Ada');
  assert.equal(players[0].lives, CONFIG.MAX_LIVES, 'an old save is filled in with defaults');
});

test('an unreadable save starts fresh instead of stopping the game', () => {
  const { Store, CONFIG, mem } = game();
  mem.set(CONFIG.STORAGE_KEY, '{not json');
  assert.equal(Store.load().players.length, 0);
});

test('lives come back one per regen period, up to the maximum', () => {
  const { Store, CONFIG } = game();
  const regen = CONFIG.LIFE_REGEN_MS;
  const p = Store.newPlayer('Ada', 'leo');
  Object.assign(p, { lives: 3, lifeTs: 0 });
  Store.refreshLives(p, 2.5 * regen);
  assert.equal(p.lives, 5);
  assert.equal(p.lifeTs, 2 * regen, 'the half period already waited still counts');
  Store.refreshLives(p, 1000 * regen);
  assert.equal(p.lives, CONFIG.MAX_LIVES);
});

test('losing a life at full lives starts the regen clock then', () => {
  const { Store, CONFIG } = game();
  const p = Store.newPlayer('Ada', 'leo');
  p.lifeTs = 0; // long ago
  Store.loseLife(p);
  assert.equal(p.lives, CONFIG.MAX_LIVES - 1);
  const wait = Store.msToNextLife(p);
  assert.ok(wait > CONFIG.LIFE_REGEN_MS - 5000 && wait <= CONFIG.LIFE_REGEN_MS, `${wait}ms`);
});
