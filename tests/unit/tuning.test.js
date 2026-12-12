'use strict';
// Tuning data on the phone (js/tuning.js): attempt records, daily counts,
// errors, the off switch, and what's sent. The server's side is checked by
// tools/race-smoke.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load, LOGIC } = require('../../tools/load');

const Store = { save() {}, totalStars: p => Object.values(p.levels).reduce((s, l) => s + l.stars, 0) };
const Race = { up: true, calls: [], answer: 'ok', available() { return this.up; } };
Race.call = async (route, body) => {
  if (Race.answer === 'offline') throw Object.assign(new Error('offline'), { code: 'offline', status: 0 });
  if (Race.answer === 'refused') throw Object.assign(new Error('bad_tuning'), { code: 'bad_tuning', status: 400 });
  if (Race.answer === 'busy') throw Object.assign(new Error('slow_down'), { code: 'slow_down', status: 429 });
  Race.calls.push({ route, body: JSON.parse(JSON.stringify(body)) });
  if (Race.during) Race.during();
  return { ok: true };
};
// Arrays and objects made inside the scripts' own context are copied out
// ([...a], { ...o }) before deepEqual, which compares prototypes too.
const { Tuning, TUNING } = load([...LOGIC, 'tuning.js'], { globals: { Store, Race } });
const player = (id = 'p1') => ({ id, name: 'Willow', unlocked: 12, stardust: 340, powerups: { comet: 2, bomb: 1 }, levels: { 1: { stars: 3 }, 2: { stars: 2 } } });
const fresh = () => {
  Tuning.data = null;
  Tuning.load();
  Object.assign(Race, { up: true, calls: [], answer: 'ok', during: null });
  Tuning.sentAt = 0;
};

test('the release named in tuning data is the one the app caches (sw.js)', () => {
  const sw = fs.readFileSync(path.join(__dirname, '..', '..', 'sw.js'), 'utf8');
  assert.equal(TUNING.VERSION, /CACHE = 'infinite-bubble-(v\d+)'/.exec(sw)[1], 'bump TUNING.VERSION in js/tuning.js with CACHE in sw.js');
});

test('each player on a phone gets their own anonymous id, kept until they\'re deleted', () => {
  fresh();
  const a = Tuning.id(player('p1')), b = Tuning.id(player('p2'));
  assert.match(a, /^[A-Za-z0-9]{16}$/);
  assert.notEqual(a, b);
  assert.equal(Tuning.id(player('p1')), a);
  Tuning.forget(player('p1'));
  assert.notEqual(Tuning.id(player('p1')), a);
});

test('an attempt record: what a win and a forge loss hold', () => {
  const now = new Date(2026, 11, 6, 20, 15);
  const win = { won: true, stars: 3, score: 4200, castsAllowed: 24, castsSpent: 19, castsLeft: 5, orbsLeft: 0, spiritsLeft: 0, continues: 1, powerupsUsed: 2, playSecs: 133, bestCombo: 4, skillShots: 1 };
  const r = Tuning.attemptRecord({ key: 'AbCdEfGh12', replay: true }, { mode: 'campaign', n: 12 }, { layout: 'static', objective: 'clear' }, win, null, now);
  assert.deepEqual({ ...r }, {
    k: 'AbCdEfGh12', at: now.getTime(), tz: now.getTimezoneOffset(), v: TUNING.VERSION, mode: 'campaign', level: 12, code: '', difficulty: '',
    layout: 'static', objective: 'clear', ended: 'won', replay: true, stars: 3, score: 4200,
    allowed: 24, used: 19, left: 5, orbsLeft: 0, familiarsLeft: 0, continues: 1, powerups: 2, secs: 133, bestCombo: 4, skillShots: 1,
  });
  const lost = { won: false, reason: 'danger', stars: 0, score: 800, castsAllowed: 30, castsSpent: 12, castsLeft: 18, orbsLeft: 14, spiritsLeft: 3, playSecs: 60 };
  const f = Tuning.attemptRecord({ key: 'k', replay: false }, { mode: 'forge', opts: {} }, { layout: 'reveal', objective: 'rescue', code: 'K7Q2M', difficulty: 'wicked' }, lost, null, now);
  assert.deepEqual([f.mode, f.level, f.code, f.difficulty, f.ended, f.stars, f.orbsLeft, f.familiarsLeft, f.continues], ['forge', 0, 'K7Q2M', 'wicked', 'danger', 0, 14, 3, 0]);
  assert.equal(Tuning.attemptRecord({ key: 'k' }, { mode: 'campaign', n: 3 }, { layout: 'static', objective: 'clear' }, lost, 'quit').ended, 'quit');
  assert.match(Tuning.attemptKey(), /^[A-Za-z0-9]{10}$/);
});

test('attempts are kept for every player, one per attempt, up to a limit', () => {
  fresh();
  const p = player();
  Tuning.recordAttempt(p, { k: 'a', ended: 'shots' });
  Tuning.recordAttempt(p, { k: 'b', ended: 'shots' });
  Tuning.recordAttempt(p, { k: 'a', ended: 'won' }); // continued, then won: replaces its first record
  assert.deepEqual([...Tuning.data.attempts.map(x => `${x.k}:${x.ended}`)], ['a:won', 'b:shots']);
  assert.equal(Tuning.data.attempts[0].a, Tuning.id(p), 'carries the player\'s anonymous id, not their name');
  for (let i = 0; i < TUNING.KEPT.attempts + 5; i++) Tuning.recordAttempt(p, { k: `n${i}` });
  assert.equal(Tuning.data.attempts.length, TUNING.KEPT.attempts);
  assert.equal(Tuning.data.attempts[0].k, 'n5', 'past the limit, the oldest go');
});

test('stardust and features are counted per player and day', () => {
  fresh();
  const p = player();
  const day1 = new Date(2026, 11, 6, 10), day2 = new Date(2026, 11, 7, 10);
  Tuning.count(p, 'earn', 'win:campaign', 25, day1);
  Tuning.count(p, 'earn', 'win:campaign', 30, day1);
  Tuning.count(p, 'spend', 'powerup:comet', 60, day1);
  Tuning.count(p, 'earn', 'win:campaign', 10, day2);
  Tuning.count(p, 'earn', 'fortune', 0, day1); // nothing earned: nothing counted
  Tuning.use(p, 'screen:shop');
  Tuning.use(null, 'screen:players'); // nobody chosen yet: not counted
  const rows = Object.values(Tuning.data.counts).map(c => `${c.day} ${c.kind} ${c.what} ${c.total}/${c.times}`).sort();
  assert.deepEqual([...rows].filter(r => !r.includes('screen:')), [
    '2026-12-06 earn win:campaign 55/2', '2026-12-06 spend powerup:comet 60/1', '2026-12-07 earn win:campaign 10/1',
  ]);
  assert.equal(rows.filter(r => r.includes('screen:shop')).length, 1);
});

test('an error is kept once per message and place, with how many times', () => {
  fresh();
  Tuning.context = () => ({ screen: 'gameScreen', player: player() });
  for (let i = 0; i < 3; i++) Tuning.error({ msg: 'Cannot read x of null', src: 'js/game.js:120:7', stack: 'at fire' });
  Tuning.error({ msg: 'Another', src: 'js/ui.js:5:1' });
  assert.deepEqual([...Tuning.data.errors.map(e => `${e.msg} @ ${e.src} ×${e.n} on ${e.screen}`)], [
    'Cannot read x of null @ js/game.js:120:7 ×3 on gameScreen', 'Another @ js/ui.js:5:1 ×1 on gameScreen',
  ]);
  for (let i = 0; i < 50; i++) Tuning.error({ msg: `flood ${i}` });
  assert.equal(Tuning.data.errors.length, TUNING.KEPT.errors, 'a flood of different errors stops at the limit');
  Tuning.context = null;
});

test('turned off: nothing is collected, and what was waiting goes', async () => {
  fresh();
  const p = player();
  Tuning.recordAttempt(p, { k: 'a' });
  Tuning.use(p, 'session');
  Tuning.setEnabled(false);
  Tuning.recordAttempt(p, { k: 'b' });
  Tuning.use(p, 'session');
  Tuning.error({ msg: 'x' });
  Tuning.snapshot(p);
  assert.deepEqual([Tuning.data.attempts.length, Object.keys(Tuning.data.counts).length, Tuning.data.errors.length], [0, 0, 0]);
  assert.equal(await Tuning.send({ hurry: true }), false);
  assert.equal(Race.calls.length, 0);
  Tuning.setEnabled(true);
});

test('sending: one batch, kept while the server is away, let go if refused, and nothing counted twice', async () => {
  fresh();
  const p = player();
  for (let i = 0; i < TUNING.BATCH.attempts + 2; i++) Tuning.recordAttempt(p, { k: `r${i}` });
  Tuning.count(p, 'earn', 'win:campaign', 20);
  Tuning.snapshot(p);
  Tuning.error({ msg: 'boom' });

  Race.answer = 'offline';
  assert.equal(await Tuning.send({ hurry: true }), false);
  Race.answer = 'busy';
  assert.equal(await Tuning.send({ hurry: true }), false);
  assert.equal(Tuning.data.attempts.length, TUNING.BATCH.attempts + 2, 'nothing lost while away or busy');

  // While this batch is on its way: the first attempt is continued, more
  // stardust comes in, and the error happens again.
  Race.answer = 'ok';
  Race.during = () => {
    Tuning.recordAttempt(p, { k: 'r0', ended: 'won' });
    Tuning.count(p, 'earn', 'win:campaign', 5);
    Tuning.error({ msg: 'boom' });
  };
  assert.equal(await Tuning.send({ hurry: true }), true);
  Race.during = null;
  const sent = Race.calls[0].body;
  assert.equal(Race.calls[0].route, 'tune');
  assert.equal(sent.attempts.length, TUNING.BATCH.attempts, 'one batch at a time');
  assert.deepEqual(sent.counts.map(c => `${c.what} ${c.total}`), ['win:campaign 20']);
  assert.deepEqual([sent.snapshots[0].level, sent.snapshots[0].stars, sent.snapshots[0].dust, sent.snapshots[0].powerups], [12, 5, 340, 3]);
  assert.equal(sent.errors[0].n, 1);
  // What changed meanwhile waits to go again; the rest is off the phone.
  const B = TUNING.BATCH.attempts;
  assert.deepEqual([...Tuning.data.attempts.map(x => x.k)], ['r0', `r${B}`, `r${B + 1}`]);
  assert.deepEqual([...Object.values(Tuning.data.counts).filter(c => c.dirty).map(c => c.total)], [25]);
  assert.deepEqual([...Tuning.data.errors.map(e => e.n)], [1]);
  assert.deepEqual({ ...Tuning.data.snapshots }, {});

  // Too soon for another unhurried send.
  assert.equal(await Tuning.send(), false);
  Race.answer = 'refused';
  assert.equal(await Tuning.send({ hurry: true }), true);
  assert.equal(Tuning.data.attempts.length, 0, 'refused outright: let go rather than offered forever');
  Race.up = false;
  Tuning.recordAttempt(p, { k: 'later' });
  assert.equal(await Tuning.send({ hurry: true }), false, 'no server: it waits');
  assert.equal(Tuning.data.attempts.length, 1);
});
