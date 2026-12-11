'use strict';
// Saves and lives (js/storage.js), with an in-memory localStorage.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../../tools/load');

// date: the day the game thinks it is (as the address's ?date= sets it).
// Mid-July has no festival running.
function game(date = '2026-07-10') {
  const mem = new Map();
  const localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } };
  const location = { search: `?date=${date}` };
  const { Store, CONFIG } = load(['util.js', 'seasons.js', 'storage.js'], { globals: { localStorage, location, URLSearchParams } });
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

test('an older save keeps its stars towards the next Star Chest, without chests piling up', () => {
  const { Store, CONFIG, mem } = game();
  const levels = {};
  for (let n = 1; n <= 12; n++) levels[n] = { stars: 3, score: 1 }; // 36 stars
  mem.set(CONFIG.STORAGE_KEY, JSON.stringify({ version: 1, players: [{ name: 'Ada', sign: 'leo', levels }] }));
  const p = Store.load().players[0];
  const chest = Store.chest(p);
  assert.equal(chest.have, 36 % CONFIG.STAR_CHEST);
  assert.equal(chest.ready, false);
});

test('a Star Chest opens once per full set of stars', () => {
  const { Store, CONFIG } = game();
  const p = Store.newPlayer('Ada', 'leo');
  assert.equal(Store.openChest(p), 0, 'nothing to open yet');
  for (let n = 1; n <= 5; n++) Store.recordWin(p, n, 3, 100);
  assert.equal(Store.chest(p).have, CONFIG.STAR_CHEST);
  assert.equal(Store.openChest(p), 1);
  assert.equal(Store.chest(p).have, 0);
  assert.equal(Store.openChest(p), 0, 'the same stars never open a second chest');
  Store.recordWin(p, 1, 3, 100); // replaying a 3-star level adds no stars
  assert.equal(Store.chest(p).have, 0);
});

test('the first-win bonus pays once a day, and the Lucky Streak tops out at tier 3', () => {
  const { Store } = game();
  const p = Store.newPlayer('Ada', 'leo');
  assert.equal(Store.claimFirstWin(p), true);
  assert.equal(Store.claimFirstWin(p), false);
  p.firstWinDay = '2000-01-01';
  assert.equal(Store.firstWinAvailable(p), true, 'a new day brings it back');
  for (const [wins, tier] of [[0, 0], [1, 1], [2, 2], [3, 3], [9, 3]]) {
    p.winStreak = wins;
    assert.equal(Store.streakTier(p), tier);
  }
});

test('a new player starts with no powerups, and they open one at a time', () => {
  const { Store } = game();
  const p = Store.newPlayer('Ada', 'leo');
  assert.deepEqual(Object.values(p.powerups).filter(Boolean), [], 'powerups come with their lessons');
  const at = n => { p.unlocked = n; return Store.openPowerups(p).sort().join(' '); };
  assert.equal(at(7), '');
  assert.equal(at(8), 'bomb');
  assert.equal(at(17), 'bomb comet');
  assert.equal(at(31), 'bomb comet prism');
  assert.equal(at(47), 'bomb comet crystal prism');
  for (const [what, from] of [['meter', 21], ['festivals', 24], ['forge', 67]]) {
    p.unlocked = from - 1;
    assert.equal(Store.opens(p, what), false, `${what} before level ${from}`);
    p.unlocked = from;
    assert.equal(Store.opens(p, what), true, `${what} from level ${from}`);
  }
});

test('festivals open for a new player while one is running, and only then', () => {
  const yule = game('2026-12-10').Store, july = game('2026-07-10').Store;
  assert.equal(yule.opens(yule.newPlayer('Ada', 'leo'), 'festivals'), true, 'Yule is on: open from level 1');
  assert.equal(yule.opens(yule.newPlayer('Ada', 'leo'), 'forge'), false, 'nothing else opens early');
  assert.equal(july.opens(july.newPlayer('Ada', 'leo'), 'festivals'), false, 'no festival: wait for level 24');
  assert.equal(july.opens({ ...july.newPlayer('Ada', 'leo'), tips: { festivals: true } }, 'festivals'), true, 'met at Yule: stays open after it');
});

test('a powerup or feature already met stays open, even when its level has moved later', () => {
  const { Store } = game();
  const p = Store.newPlayer('Ada', 'leo');
  // Met the Comet at level 9 and the Cosmic Meter at 12, when they came sooner.
  Object.assign(p, { unlocked: 13, tips: { bomb: true, comet: true, meter: true } });
  assert.equal(Store.openPowerups(p).sort().join(' '), 'bomb comet');
  assert.equal(Store.opens(p, 'meter'), true);
  assert.equal(Store.opens(p, 'forge'), false, 'not what they have yet to meet');
});

test('a reward never gives a powerup the player cannot use yet', () => {
  const { Store } = game();
  const p = Store.newPlayer('Ada', 'leo');
  assert.equal(JSON.stringify(Store.fitReward(p, { stardust: 10, powerups: { prism: 2 } })), JSON.stringify({ stardust: 50, powerups: {} }), 'none open: stardust instead');
  p.unlocked = 12;
  const r = Store.fitReward(p, { powerups: { prism: 1, crystal: 1, bomb: 1 } });
  assert.deepEqual([...Object.keys(r.powerups).filter(id => !['bomb', 'comet'].includes(id))], []);
  assert.equal(Object.values(r.powerups).reduce((a, b) => a + b, 0), 3, 'as many as before');
});

test('volumes: a new player starts at the usual loudness, and an old save keeps its sound on or off', () => {
  const { Store, CONFIG, mem } = game();
  const p = Store.newPlayer('Ada', 'leo');
  assert.deepEqual([p.settings.soundVol, p.settings.musicVol], [0.7, 0.7]);
  mem.set(CONFIG.STORAGE_KEY, JSON.stringify({ version: 1, lastPlayer: null, players: [{ name: 'Old', sign: 'leo', settings: { sound: true, music: false, haptics: true } }] }));
  const old = Store.load().players[0];
  assert.deepEqual([old.settings.soundVol, old.settings.musicVol], [0.7, 0], 'music that was off stays off');
});

test('aiming hints turn themselves off once, past level 30, and stay on if turned back on', () => {
  const { Store, CONFIG, mem } = game();
  const p = Store.newPlayer('Ada', 'leo');
  assert.equal(p.settings.hints, true, 'a new player starts with hints');
  for (let n = 1; n < CONFIG.HINTS_UNTIL; n++) Store.recordWin(p, n, 3, 100);
  assert.equal(p.settings.hints, true, 'still on before the last of the first 30');
  Store.recordWin(p, CONFIG.HINTS_UNTIL, 3, 100);
  assert.equal(p.settings.hints, false, 'off once level 30 is beaten');
  p.settings.hints = true; // the player turns them back on
  Store.recordWin(p, CONFIG.HINTS_UNTIL + 1, 3, 100);
  assert.equal(p.settings.hints, true, 'and they stay on');
  // A save already past level 30 is switched off when it loads, once.
  mem.set(CONFIG.STORAGE_KEY, JSON.stringify({ version: 1, lastPlayer: null, players: [{ name: 'Old', sign: 'leo', unlocked: 45 }] }));
  assert.equal(Store.load().players[0].settings.hints, false);
});
