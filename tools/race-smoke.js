'use strict';
// Checks a Star Race server from end to end: every call, the group rules and
// the CORS header the game needs.
//
//   node tools/race-smoke.js https://race.example.com/ [https://NAME.github.io]
//
// The second address is the game's, which the server must allow (it is in
// 'origins' in ib-race-config.php). Three test players are made, kept off the
// global board, and deleted at the end along with their group and their
// level records.

const [base, origin = 'https://tehbillis.github.io'] = process.argv.slice(2);
if (!base) {
  console.error('Usage: node tools/race-smoke.js <race server address> [game address]');
  process.exit(2);
}

let failures = 0;
const check = (ok, what) => {
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${what}`);
  if (!ok) failures++;
};

async function call(route, body = {}, who = null, headers = {}) {
  const res = await fetch(`${base}${base.includes('?') ? '&' : '?'}r=${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8', Origin: origin, ...headers },
    body: JSON.stringify(who ? { ...body, id: who.id, key: who.key } : body),
  });
  let data = null;
  try { data = await res.json(); } catch { /* not JSON: data stays null */ }
  return { status: res.status, data: data || {}, headers: res.headers };
}

(async () => {
  console.log(`Star Race server at ${base}`);
  const ping = await call('ping');
  check(ping.data.ok === true, `ping answers (${ping.status} ${JSON.stringify(ping.data)})`);
  if (!ping.data.ok) {
    console.log(ping.data.error === 'setup'
      ? '  The server can\'t find ib-race-config.php in a folder above it.'
      : ping.data.error === 'database' ? '  The database login in ib-race-config.php is wrong, or schema.sql was not imported.' : '');
    process.exit(1);
  }
  check(ping.headers.get('access-control-allow-origin') === origin, `the game's address ${origin} is allowed (CORS)`);
  const stranger = await call('ping', {}, null, { Origin: 'https://not-the-game.example' });
  check(!stranger.headers.get('access-control-allow-origin'), 'other web addresses are not allowed');
  const week = ping.data.week;

  // Three players, all off the global board.
  const join = async name => {
    const r = await call('join', { name, sign: 'leo', global: false });
    check(r.data.ok && r.data.id && /^[0-9a-f]{48}$/.test(r.data.key || ''), `${name} joins the race`);
    return r.data;
  };
  const a = await join('Smoke Owner'), b = await join('Smoke Friend'), c = await join('Smoke Third');
  try {
    check((await call('join', { name: '<script>', sign: 'leo' })).data.error === 'bad_name', 'a name with symbols is refused');
    check((await call('card', { week, stars: 5 }, { id: a.id, key: 'f'.repeat(48) })).status === 401, 'a wrong key is refused');

    const card = (who, n, extra = {}) => call('card', { week, stars: n, wins: n, freed: n * 2, sky: n * 1000, level: 10 + n, total: 30 + n, name: 'Smoke ' + n, sign: 'leo', global: false, ...extra }, who);
    check((await card(a, 9)).data.ok, 'the owner sends a card');
    check((await card(b, 4)).data.ok, 'a friend sends a card');
    check((await card(a, 3)).data.ok, 'an older, smaller card is taken without lowering the week');
    check((await card(a, 99999)).data.error === 'bad_number', 'an impossible number is refused');
    check((await card(a, 1, { week: '2001-W01' })).data.error === 'bad_week', 'a week long past is refused');

    // A group, its code kept by the owner.
    const made = await call('group_create', { week, name: 'Smoke Group', membersCanShare: false }, a);
    const g = made.data.groups?.[0];
    check(made.data.ok && g && g.owner && /^[A-Z2-9]{6}$/.test(g.code || ''), 'the owner creates a group and sees its invite code');
    const peek = await call('group_peek', { code: g.code });
    check(peek.data.group?.name === 'Smoke Group' && peek.data.group.members === 1, 'an invite shows the group before joining');

    const bJoined = await call('group_join', { week, code: g.code }, b);
    const bView = bJoined.data.groups?.[0];
    check(bJoined.data.ok && bView && !bView.owner, 'a friend joins with the code');
    check(bView && bView.code === null, 'with sharing restricted, a member doesn\'t get the code');
    const mine = bView?.members.find(m => m.you);
    const owner = bView?.members.find(m => m.owner);
    check(mine?.stars === 4 && owner?.stars === 9 && owner.sky === 9000, 'the group board shows each member\'s week (the larger card kept)');

    await call('group_settings', { week, group: g.id, membersCanShare: true }, a);
    check((await call('groups', { week }, b)).data.groups?.[0]?.code === g.code, 'once the owner allows it, members get the code to share');
    check((await call('group_settings', { week, group: g.id, membersCanShare: false }, b)).status === 403, 'a member can\'t change the group\'s settings');

    // Removing a member, for good.
    await call('group_join', { week, code: g.code }, c);
    check((await call('group_remove', { week, group: g.id, racer: c.id }, b)).status === 403, 'a member can\'t remove anyone');
    const removed = await call('group_remove', { week, group: g.id, racer: c.id }, a);
    check(removed.data.groups?.[0]?.members.length === 2, 'the owner removes a member');
    check((await call('groups', { week }, c)).data.groups?.length === 0, 'the removed member no longer sees the group');
    check((await call('group_join', { week, code: g.code }, c)).data.error === 'removed', 'the removed member can\'t rejoin with the code');

    // A new code: the old invite stops working.
    const fresh = await call('group_code', { week, group: g.id }, a);
    const code2 = fresh.data.groups?.[0]?.code;
    check(code2 && code2 !== g.code, 'the owner makes a new invite code');
    check((await call('group_peek', { code: g.code })).data.error === 'no_group', 'the old invite no longer works');

    check((await call('group_leave', { week, group: g.id }, a)).data.error === 'owner_cannot_leave', 'the owner can\'t leave their own group (they delete it)');
    check((await call('group_leave', { week, group: g.id }, b)).data.groups?.length === 0, 'a member leaves the group');

    const board = await call('board', { week }, a);
    const bd = board.data.board;
    check(board.data.ok && bd && ['stars', 'sky', 'level'].every(k => Array.isArray(bd[k]?.top)), 'the global boards answer');
    check(bd && !bd.stars.top.some(r => r.id === a.id) && bd.stars.you.rank === null && bd.stars.you.value === 9, 'a player off the global board isn\'t listed, but sees their own numbers');
    check(bd && bd.totals.racers >= 2, `this week's totals count every racer (${bd && bd.totals.racers} this week)`);

    // Level records, for balancing the levels.
    const play = (k, more = {}) => ({
      k, at: Date.now(), tz: new Date().getTimezoneOffset(), mode: 'campaign', level: 12, code: '', difficulty: '',
      layout: 'static', objective: 'clear', ended: 'shots', replay: false, stars: 0, score: 1200,
      allowed: 24, used: 24, left: 0, orbsLeft: 7, familiarsLeft: 0, continues: 0, powerups: 1, secs: 95, ...more,
    });
    const forge = { mode: 'forge', level: 0, code: 'K7Q2M', difficulty: 'mystic', layout: 'reveal', objective: 'rescue', ended: 'won', stars: 2, left: 5, orbsLeft: 0 };
    const took = await call('plays', { plays: [play('SmokePlay1'), play('SmokePlay2', forge)] }, a);
    check(took.data.saved === 2 && took.data.skipped === 0, `level records are taken (${JSON.stringify(took.data)})`);
    const again = await call('plays', { plays: [play('SmokePlay1', { ended: 'won', stars: 3, continues: 1, used: 27, left: 2 })] }, a);
    check(again.data.saved === 1, 'a continued attempt sends its record again, to replace the first');
    const odd = await call('plays', { plays: [play('SmokePlay3', { at: Date.now() - 90 * 86400000 }), play('SmokePlay4', { mode: 'arcade' }), play('SmokePlay5')] }, a);
    check(odd.data.saved === 1 && odd.data.skipped === 2, 'odd records (too old, unknown mode) are skipped and the rest kept');
    check((await call('plays', { plays: Array.from({ length: 51 }, (_, i) => play(`SmokeBig${String(i).padStart(2, '0')}`)) }, a)).data.error === 'bad_plays', 'too many records at once are refused');
    check((await call('plays', { plays: [play('SmokePlay6')] }, { id: a.id, key: 'f'.repeat(48) })).status === 401, 'records need the player\'s key');

    check((await call('group_delete', { week, group: g.id }, a)).data.groups?.length === 0, 'the owner deletes the group');
  } finally {
    for (const who of [a, b, c]) if (who?.id) await call('forget', {}, who);
    check((await call('groups', { week }, a)).status === 401, 'leaving the race deletes the player');
  }
  console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
  process.exit(failures ? 1 : 0);
})().catch(e => {
  console.error(`Couldn't reach ${base}: ${e.message}`);
  process.exit(1);
});
