'use strict';
// The Star Race's rules on the device: the week, the Weekly Sky, counting,
// the Together goal and its chest. (The server has its own end-to-end check:
// tools/race-smoke.js.)
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, LOGIC } = require('../../tools/load');

let saves = 0;
const Store = { save: () => { saves++; }, totalStars: p => Object.values(p.levels).reduce((s, l) => s + l.stars, 0) };
// Arrays and objects made inside the scripts' own context are copied out
// ([...a], { ...o }) before deepEqual, which compares prototypes too.
const { Race, RACE } = load([...LOGIC, 'race.js'], { globals: { Store } });
const day = (y, m, d) => new Date(y, m - 1, d, 12);
const player = () => ({ id: 'p1', name: 'Willow', sign: 'sagittarius', unlocked: 12, levels: { 1: { stars: 3 }, 2: { stars: 2 } } });

test('weeks are ISO weeks, as the server counts them, across year ends', () => {
  // Expected keys from PHP's DateTime format 'o-\WW', which the server uses.
  const cases = {
    '2026-12-06': '2026-W49', '2026-12-07': '2026-W50', '2026-12-31': '2026-W53', '2027-01-01': '2026-W53',
    '2027-01-03': '2026-W53', '2027-01-04': '2027-W01', '2024-12-29': '2024-W52', '2024-12-30': '2025-W01',
    '2021-01-03': '2020-W53', '2020-12-31': '2020-W53',
  };
  for (const [date, week] of Object.entries(cases)) {
    const [y, m, d] = date.split('-').map(Number);
    assert.equal(Race.weekKey(day(y, m, d)), week, date);
  }
});

test('the race ends on Sunday night', () => {
  assert.equal(Race.daysLeft(day(2026, 12, 6)), 0); // Sunday
  assert.equal(Race.endsText(day(2026, 12, 6)), 'ends tonight');
  assert.equal(Race.endsText(day(2026, 12, 5)), 'ends tomorrow');
  assert.equal(Race.endsText(day(2026, 12, 7)), '7 days left'); // Monday
});

test('the Weekly Sky is one level for everyone each week, and a new one next week', () => {
  const a = Race.skyCode('2026-W49');
  assert.match(a, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/);
  assert.equal(Race.skyCode('2026-W49'), a);
  assert.notEqual(Race.skyCode('2026-W50'), a);
  const opts = Race.skyOpts('2026-W49');
  assert.equal(opts.difficulty, RACE.SKY_DIFFICULTY);
  assert.ok(Race.isSky({ ...opts }, '2026-W49'));
  assert.ok(!Race.isSky({ ...opts, layout: 'reveal' }, '2026-W49'), 'the same code with other settings is another level');
  assert.ok(!Race.isSky({ ...opts, code: 'AAAAA' }, '2026-W49'));
});

test('a week is counted on the device and starts afresh each Monday', () => {
  const p = player();
  Race.count(p, { stars: 2, wins: 1, freed: 5 }, day(2026, 12, 3));
  Race.count(p, { stars: -1, wins: 1, freed: 4, sky: 900 }, day(2026, 12, 4)); // a replay with fewer stars adds none
  Race.count(p, { sky: 700 }, day(2026, 12, 5));
  assert.deepEqual({ ...p.race }, { id: null, key: null, global: true, sent: null, week: '2026-W49', stars: 2, wins: 2, freed: 9, sky: 900 });
  Object.assign(p.race, { id: 7, key: 'k', chestWeek: '2026-W49' });
  Race.count(p, { stars: 1 }, day(2026, 12, 7));
  assert.equal(p.race.week, '2026-W50');
  assert.deepEqual([p.race.stars, p.race.wins, p.race.freed, p.race.sky], [1, 0, 0, 0]);
  assert.deepEqual([p.race.id, p.race.key, p.race.chestWeek], [7, 'k', '2026-W49'], 'who they are, and last week\'s chest, are kept');
});

test('the card carries the week, the Star Map and a name the boards can show', () => {
  const p = player();
  p.name = 'Wil🌙low <3';
  Race.count(p, { stars: 3, wins: 2, freed: 6, sky: 1200 }, day(2026, 12, 3));
  const card = Race.card(p, day(2026, 12, 3));
  assert.deepEqual({ ...card }, { week: '2026-W49', stars: 3, wins: 2, freed: 6, sky: 1200, level: 12, total: 5, name: 'Willow 3', sign: 'sagittarius', global: true });
  assert.equal(Race.cleanName('🌙✨'), 'Stargazer');
  assert.equal(Race.cleanName('O\'Brien-Smith Jr.'), 'O\'Brien-Smith Jr');
  assert.equal(Race.cleanName('Zoë  Ángel'), 'Zoë Ángel');
});

test('invite codes are 6 characters, with no 0/O or 1/I', () => {
  assert.equal(Race.normalCode(' k7q2-mx '), 'K7Q2MX');
  assert.ok(Race.validCode('K7Q2MX'));
  assert.ok(!Race.validCode('K7Q2M'));
  assert.ok(!Race.validCode('K7Q2M0'));
});

const group = (...members) => ({ id: 1, name: 'Hollow Oak', members: members.map((m, i) => ({ id: i + 1, stars: 0, sky: 0, freed: 0, lastStars: 0, lastSky: 0, you: false, ...m })) });

test('a group\'s boards, last week\'s crowns and where you stand', () => {
  const g = group({ name: 'Rowan', stars: 44, sky: 300, lastStars: 52 }, { name: 'Willow', stars: 41, sky: 900, lastSky: 61040, you: true }, { name: 'Sage', stars: 29 });
  assert.deepEqual([...Race.ranked(g.members, 'stars').map(m => m.name)], ['Rowan', 'Willow', 'Sage']);
  assert.deepEqual([...Race.ranked(g.members, 'sky').map(m => m.name)], ['Willow', 'Rowan', 'Sage']);
  const c = Race.crowns(g.members);
  assert.equal(c.stars.name, 'Rowan');
  assert.equal(c.sky.name, 'Willow');
  assert.deepEqual({ ...Race.crowns(group({ name: 'A' }).members) }, { stars: null, sky: null }, 'no crown when nobody raced last week');
  const s = Race.standing(g);
  assert.deepEqual([s.place, s.of, s.gap, s.ahead.name, s.next.name], [2, 3, 3, 'Rowan', 'Sage']);
});

test('Together: a goal of familiars that grows with the group, and one chest a week', () => {
  assert.equal(Race.together(group({}, {}, {}, {})).goal, 4 * RACE.TOGETHER_PER);
  assert.equal(Race.together(group({})).goal, 2 * RACE.TOGETHER_PER, 'a group of one still needs two members\' worth');
  const p = player();
  Object.assign(Race.ensure(p), { id: 3, key: 'k' });
  const short = group({ freed: 100, you: true }, { freed: 40 });
  const there = group({ freed: 100, you: true }, { freed: 60 });
  assert.equal(Race.chestReady(p, [short]), false);
  assert.equal(Race.chestReady(p, [short, there]), true);
  Race.cache[p.id] = { groups: [short, there] };
  saves = 0;
  assert.equal(Race.claimChest(p), true);
  assert.equal(saves, 1);
  assert.equal(Race.chestReady(p, [there]), false, 'claimed for this week, whichever group got there');
  assert.equal(Race.claimChest(p), false);
});

test('a level record: what a win and a forge loss send', () => {
  const now = new Date(2026, 11, 6, 20, 15);
  const win = { won: true, stars: 3, score: 4200, castsAllowed: 24, castsSpent: 19, castsLeft: 5, orbsLeft: 0, spiritsLeft: 0, continues: 1, powerupsUsed: 2, playSecs: 133 };
  const r = Race.playRecord({ key: 'AbCdEfGh12', replay: true }, { mode: 'campaign', n: 12 }, { layout: 'static', objective: 'clear' }, win, null, now);
  assert.deepEqual({ ...r }, {
    k: 'AbCdEfGh12', at: now.getTime(), tz: now.getTimezoneOffset(), mode: 'campaign', level: 12, code: '', difficulty: '',
    layout: 'static', objective: 'clear', ended: 'won', replay: true, stars: 3, score: 4200,
    allowed: 24, used: 19, left: 5, orbsLeft: 0, familiarsLeft: 0, continues: 1, powerups: 2, secs: 133,
  });
  const lost = { won: false, reason: 'danger', stars: 0, score: 800, castsAllowed: 30, castsSpent: 12, castsLeft: 18, orbsLeft: 14, spiritsLeft: 3, playSecs: 60 };
  const f = Race.playRecord({ key: 'k', replay: false }, { mode: 'forge', opts: {} }, { layout: 'reveal', objective: 'rescue', code: 'K7Q2M', difficulty: 'wicked' }, lost, null, now);
  assert.deepEqual([f.mode, f.level, f.code, f.difficulty, f.ended, f.stars, f.orbsLeft, f.familiarsLeft, f.continues], ['forge', 0, 'K7Q2M', 'wicked', 'danger', 0, 14, 3, 0]);
  assert.equal(Race.playRecord({ key: 'k' }, { mode: 'campaign', n: 3 }, { layout: 'static', objective: 'clear' }, lost, 'quit').ended, 'quit');
  assert.match(Race.playKey(), /^[A-Za-z0-9]{10}$/);
});

test('level records wait on the phone, only for racers, one per attempt', () => {
  const p = player();
  const rec = (k, ended = 'shots') => ({ k, ended });
  assert.equal(Race.recordPlay(p, rec('a')), false, 'not a racer: nothing is kept');
  assert.equal(p.race?.plays, undefined);
  Object.assign(Race.ensure(p), { id: 3, key: 'k' });
  Race.recordPlay(p, rec('a'));
  Race.recordPlay(p, rec('b'));
  Race.recordPlay(p, rec('a', 'won')); // continued, then won: replaces its first record
  assert.deepEqual([...p.race.plays.map(x => `${x.k}:${x.ended}`)], ['a:won', 'b:shots']);
  for (let i = 0; i < RACE.PLAYS_KEPT + 5; i++) Race.recordPlay(p, rec(`n${i}`));
  assert.equal(p.race.plays.length, RACE.PLAYS_KEPT);
  assert.equal(p.race.plays[0].k, 'n5', 'past the limit, the oldest go');
});

test('sending level records: kept while the server is away, let go if it refuses them', async () => {
  const p = player();
  Object.assign(Race.ensure(p), { id: 3, key: 'k', plays: [] });
  const sent = [];
  let answer = 'ok';
  const call = Race.call;
  Race.call = async (route, body) => {
    if (answer === 'offline') throw Object.assign(new Error('offline'), { code: 'offline', status: 0 });
    if (answer === 'refused') throw Object.assign(new Error('bad_plays'), { code: 'bad_plays', status: 400 });
    sent.push(...body.plays.map(x => x.k));
    // A record replaced while this batch was on its way.
    if (answer === 'replaced') Race.recordPlay(p, { k: 'r0', ended: 'won' });
    return { ok: true };
  };
  try {
    for (let i = 0; i < RACE.PLAYS_BATCH + 3; i++) Race.recordPlay(p, { k: `r${i}` });
    answer = 'offline';
    await assert.rejects(Race.sendPlays(p));
    assert.equal(p.race.plays.length, RACE.PLAYS_BATCH + 3, 'nothing lost while away');
    answer = 'replaced';
    await Race.sendPlays(p);
    assert.equal(sent.length, RACE.PLAYS_BATCH, 'one batch at a time');
    const B = RACE.PLAYS_BATCH;
    assert.deepEqual([...p.race.plays.map(x => x.k)], ['r0', `r${B}`, `r${B + 1}`, `r${B + 2}`], 'the replaced record waits to go again');
    answer = 'refused';
    await Race.sendPlays(p);
    assert.equal(p.race.plays.length, 0, 'refused records are let go, not offered forever');
    Race.recordPlay(p, { k: 'z' });
    Race.forgetLocally(p);
    assert.equal(p.race.plays.length, 0, 'leaving the race clears what was waiting');
  } finally {
    Race.call = call;
  }
});
