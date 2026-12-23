'use strict';
// The Star Race's rules on the device: the week, the Weekly Sky, counting,
// the Together goal and its chest. (The server has its own end-to-end check:
// tools/race-smoke.js.)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load, LOGIC } = require('../../tools/load');

let saves = 0;
const Store = { save: () => { saves++; }, totalStars: p => Object.values(p.levels).reduce((s, l) => s + l.stars, 0) };
// Arrays and objects made inside the scripts' own context are copied out
// ([...a], { ...o }) before deepEqual, which compares prototypes too.
const { Race, RACE, RaceError } = load([...LOGIC, 'tuning.js', 'race.js'], { globals: { Store, crypto } });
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
  const { anon, ...rest } = card;
  assert.deepEqual({ ...rest }, { week: '2026-W49', stars: 3, wins: 2, freed: 6, sky: 1200, level: 12, total: 5, name: 'Willow 3', sign: 'sagittarius', global: true });
  assert.match(anon, /^[A-Za-z0-9]{16}$/, 'the card names this player\'s anonymous tuning id, to link it');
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

test('Together: a grand goal that asks more of each member the bigger the group', () => {
  assert.equal(Race.togetherGoal(2), 350);
  assert.equal(Race.togetherGoal(1), 350, 'a group of one counts as two');
  const each = n => Race.togetherGoal(n) / n;
  for (let n = 3; n <= 8; n++) assert.ok(each(n) > each(n - 1), `each member of ${n} needs more than each of ${n - 1}`);
  assert.equal(Race.together(group({}, {}, {}, {})).goal, Race.togetherGoal(4));
});

test('Together: small rewards first, the grand one at the goal, then steps that keep getting longer', () => {
  const goal = Race.togetherGoal(2);
  const steps = Array.from({ length: 9 }, (_, k) => Race.togetherStep(goal, k));
  assert.deepEqual(steps.slice(0, 5).map(s => s.at), [35, 90, 160, 245, 350]); // steps: made here, so plain arrays
  assert.equal(steps[0].stardust, 15, 'it starts with a little stardust');
  assert.ok(steps[4].grand && steps[4].at === goal, 'the grand reward is at the goal');
  const gaps = steps.slice(4).map((s, i, a) => (i ? s.at - a[i - 1].at : null)).slice(1);
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] > gaps[i - 1], 'each step past the goal is longer than the last');
  assert.ok(steps.slice(5).every(s => s.encore && s.stardust === RACE.TOGETHER_ENCORE.stardust));
  const t = Race.together(group({ freed: 120 }, { freed: 51 }));
  assert.deepEqual([t.freed, t.reached, t.next.at, t.done], [171, 3, 245, false]);
});

const ns = steps => [...steps].map(s => s.n);

test('Together: claimed once a week from your best group, all that is waiting at once', () => {
  const p = player();
  Object.assign(Race.ensure(p), { id: 3, key: 'k' });
  const short = group({ freed: 20, you: true }, { freed: 10 });
  const further = group({ freed: 100, you: true }, { freed: 70 });
  assert.equal(Race.chestReady(p, [short]), false);
  assert.deepEqual(ns(Race.togetherPending(p, [short, further])), [1, 2, 3], 'the best group counts');
  saves = 0;
  assert.deepEqual(ns(Race.claimTogether(p, [short, further])), [1, 2, 3]);
  assert.equal(saves, 1);
  assert.equal(Race.chestReady(p, [short, further]), false, 'nothing twice');
  further.members[1].freed = 200; // 300: the Star Chest step
  assert.deepEqual(ns(Race.claimTogether(p, [further])), [4]);
  further.members[1].freed = 400; // 500: the grand goal and the first step past it
  const last = Race.claimTogether(p, [further]);
  assert.deepEqual(ns(last), [5, 6]);
  assert.ok(last[0].grand && last[1].encore);
  // A Together chest claimed this week before the ladder counts as its first three steps.
  const q = player();
  Object.assign(Race.ensure(q), { id: 4, key: 'k' });
  q.race.chestWeek = q.race.week;
  assert.deepEqual(ns(Race.togetherPending(q, [further])), [4, 5, 6]);
  q.race.chestWeek = 'an old week';
  assert.equal(Race.togetherPending(q, [further]).length, 6);
});

test('only the published copies use the server, each under its own name for tuning data', () => {
  const at = origin => load([...LOGIC, 'tuning.js', 'race.js'], { globals: { Store, window: { addEventListener() {} }, location: { origin } } }).Race;
  const homes = { 'https://tehbillis.github.io': 'github_pages', 'https://infinitebubble.williamgreen.dev': 'williamgreen_dev' };
  assert.deepEqual({ ...RACE.HOMES }, homes);
  for (const [origin, name] of Object.entries(homes)) {
    assert.equal(at(origin).site(), name, origin);
    assert.equal(at(origin).api(), RACE.API, origin);
  }
  for (const origin of ['http://localhost:8000', 'https://williamgreen.dev', 'https://tehbillis.github.io.example', 'null', 'constructor']) {
    assert.deepEqual([at(origin).site(), at(origin).api()], ['', ''], origin);
  }
  // A tuning count is named site:<name>, which the server takes as [a-z0-9_]{1,24}.
  for (const name of Object.values(homes)) assert.match(name, /^[a-z0-9_]{1,24}$/);
});

test('the server\'s settings template lets in every published copy', () => {
  const sample = fs.readFileSync(path.join(__dirname, '..', '..', 'server', 'ib-race-config.sample.php'), 'utf8');
  const origins = [...sample.match(/'origins' => \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  for (const home of Object.keys(RACE.HOMES)) assert.ok(origins.includes(home), `${home} in ${origins}`);
});

// A race place moving in with an export: the server stood in for by replies, in order.
function claiming(replies) {
  const asked = [];
  Race.call = async (route, body) => {
    asked.push({ route, body: { ...body } });
    const r = replies.shift();
    if (typeof r === 'string') throw new RaceError(r);
    return r;
  };
  return asked;
}

test('a race pass is claimed with a key made here, and the week takes the best of both devices', async () => {
  const pass = 'ab'.repeat(24);
  const p = { ...player(), race: { global: true, week: Race.weekKey(), stars: 5, wins: 2, freed: 9, sky: 0, move: { id: 41, pass } } };
  assert.ok(Race.moving(p) && !Race.joined(p));
  let asked = claiming(['offline']);
  assert.equal(await Race.claim(p), 'later', 'no answer: the pass waits');
  const key = p.race.move.key;
  assert.match(key, /^[0-9a-f]{48}$/, 'the key is kept before asking');
  assert.deepEqual(asked.map(a => a.body), [{ id: 41, pass, key, week: Race.weekKey() }]);

  // Two asking at once (the card and the race screen) share one claim.
  asked = claiming([{ ok: true, card: { stars: 8, wins: 1, freed: 9, sky: 1200 } }, { ok: true }]);
  const [a, b] = await Promise.all([Race.claim(p), Race.claim(p)]);
  assert.deepEqual([a, b], ['moved', 'moved']);
  assert.equal(asked.filter(x => x.route === 'pass_claim').length, 1);
  assert.equal(asked[0].body.key, key, 'asked again with the same key, in case the first answer was lost');
  assert.ok(Race.joined(p) && !Race.moving(p));
  assert.deepEqual([p.race.id, p.race.key, p.race.move], [41, key, undefined]);
  assert.deepEqual([p.race.stars, p.race.wins, p.race.freed, p.race.sky], [8, 2, 9, 1200], 'the larger of each');
  assert.equal(await Race.claim(p), 'moved', 'racing already: nothing to ask');
});

test('a race pass the server turns down is dropped, and the old device hears its place moved', async () => {
  const p = { ...player(), race: { global: true, week: Race.weekKey(), stars: 0, wins: 0, freed: 0, sky: 0, move: { id: 41, pass: 'cd'.repeat(24) } } };
  claiming(['pass_used']);
  assert.equal(await Race.claim(p), 'pass_used');
  assert.ok(!Race.moving(p) && !Race.joined(p), 'free to join as a new racer');

  const old = { ...player(), race: { id: 41, key: 'f'.repeat(48), global: true, sent: '{}', week: Race.weekKey() } };
  Race.forgetLocally(old, true);
  assert.deepEqual([old.race.id, old.race.key, old.race.moved], [null, null, true]);
  claiming([{ ok: true, id: 52, key: 'a'.repeat(48) }, 'off']);
  Race.state = 'off';
  await Race.join(old);
  assert.equal(old.race.moved, undefined, 'joining again starts afresh');
});
