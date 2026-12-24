'use strict';
// The Star Race must never get in the way: with no server set, or a server
// that doesn't answer, nothing about it shows and the game plays as before.
// When a server does answer (a stand-in here, in the test itself), the home
// screen gets its card and a player can join. The real server has its own
// end-to-end check: node tools/race-smoke.js <address>.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = process.env.GAME_ROOT || path.join(__dirname, '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const API = 'http://race.test/';

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

// A stand-in race server: just enough to join and read a group's board.
function standIn() {
  const server = { up: true, calls: [], tune: [], cards: [] };
  server.handle = route => {
    if (!server.up) return route.abort('connectionrefused');
    const url = new URL(route.request().url());
    const r = url.searchParams.get('r');
    const body = JSON.parse(route.request().postData() || '{}');
    server.calls.push(r);
    if (r === 'tune') server.tune.push(body);
    if (r === 'card') server.cards.push(body);
    const week = body.week || '2026-W49';
    const me = { id: 1, name: body.name || 'Tester', sign: 'leo', level: 7, stars: 3, wins: 2, freed: 6, sky: 0, lastStars: 0, lastSky: 0, you: true, owner: true };
    const replies = {
      ping: { week },
      join: { id: 1, key: 'a'.repeat(48) },
      card: {},
      tune: { saved: {} },
      groups: { groups: [{ id: 5, name: 'Hollow Oak', owner: true, membersCanShare: false, code: 'K7Q2MX', members: [me, { ...me, id: 2, name: 'Rowan', sign: 'aquarius', stars: 5, you: false, owner: false }] }] },
      board: { board: { week, stars: { top: [{ rank: 1, id: 2, name: 'Rowan', sign: 'aquarius', value: 5, you: false }], you: { value: 3, rank: 2 } }, sky: { top: [], you: { value: 0, rank: null } }, level: { top: [], you: { value: 7, rank: 1 } }, totals: { racers: 2, stars: 8, wins: 4, freed: 12, allTime: 2 } } },
    };
    return route.fulfill({
      status: replies[r] ? 200 : 404,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': 'http://game.test' },
      body: JSON.stringify(replies[r] ? { ok: true, ...replies[r] } : { ok: false, error: 'no_route' }),
    });
  };
  return server;
}

async function openGame({ api = '', server = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  if (api) await context.addInitScript(`window.IB_RACE_API = ${JSON.stringify(api)};`);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'race.test') return server ? server.handle(route) : route.abort('connectionrefused');
    if (url.hostname !== 'game.test') return route.abort(); // fonts: the fallbacks are fine here
    const file = path.join(ROOT, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
  });
  await page.goto('http://game.test/');
  await page.waitForFunction(() => typeof App !== 'undefined' && App.screen === 'playersScreen');
  await page.evaluate(() => {
    const p = Store.addPlayer('Tester', 'leo');
    p.unlocked = 7;
    for (let n = 1; n < 7; n++) p.levels[n] = { stars: 2, score: 1000 };
    Grimoire.check(p); // no first-visit greetings in the way
    const fest = Seasons.current();
    if (fest) { Store.festival(p, fest).greeted = true; p.tips.festivals = true; } // greeted: festivals met too
    Store.save();
    selectPlayer(p);
  });
  // Close anything that greets the player (such as a festival), then wait for the race's answer.
  await page.evaluate(() => { if (!document.getElementById('modal').hidden) closeModal(); });
  await page.waitForFunction(() => Race.state !== 'checking');
  return { page, context, errors };
}

// Wait for something on this side of the browser (such as what the stand-in got).
async function waitFor(ok, ms = 8000) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error('timed out waiting');
    await new Promise(r => setTimeout(r, 50));
  }
}

const raceCardShown = page => page.evaluate(() => !document.getElementById('raceCard').hidden);

test('a copy of the game anywhere but its published address leaves the race off: nothing shows, nothing is sent', async () => {
  const { page, context, errors } = await openGame();
  try {
    assert.equal(await page.evaluate(() => Race.state), 'off');
    assert.equal(await page.evaluate(() => [Race.api(), RACE.API.startsWith('https://')]).then(([api, real]) => api === '' && real), true);
    assert.equal(await raceCardShown(page), false);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('a race server that does not answer keeps the race hidden, and the game plays', async () => {
  const { page, context, errors } = await openGame({ api: API });
  try {
    assert.equal(await page.evaluate(() => Race.state), 'offline');
    assert.equal(await raceCardShown(page), false);
    await page.click('#playButton', { force: true });
    await page.waitForFunction(() => App.screen === 'gameScreen');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('a race server that answers: the card shows, a player joins and sees their group', async () => {
  const server = standIn();
  const { page, context, errors } = await openGame({ api: API, server });
  try {
    assert.equal(await page.evaluate(() => Race.state), 'online');
    assert.equal(await raceCardShown(page), true);
    await page.click('#raceCard');
    await page.waitForFunction(() => App.screen === 'raceScreen');
    await page.click('.race-join-go');
    await page.waitForSelector('.race-group');
    const seen = await page.evaluate(() => ({
      joined: Race.joined(App.player),
      group: document.querySelector('.race-group-name').textContent,
      // The top three stand as moons (second, first, third), the rest in rows: read in rank order.
      rows: [...document.querySelectorAll('.race-group :is(.rp-place, .race-row)')]
        .map(r => ({ rank: r.matches('.rp-place') ? +r.className.match(/\bp(\d)/)[1] : +r.querySelector('.race-rank').textContent, name: r.querySelector('.rp-who, .race-name').textContent }))
        .sort((x, y) => x.rank - y.rank).map(r => r.name),
    }));
    assert.deepEqual(seen, { joined: true, group: 'Hollow Oak', rows: ['Rowan', 'Testeryou'] }); // ranked by stars; 'you' marks the player
    assert.ok(server.calls.includes('join') && server.calls.includes('card'), `calls: ${server.calls}`);

    // The server goes away: the race screen closes and the card hides.
    server.up = false;
    await page.evaluate(() => Race.check(true));
    await page.waitForFunction(() => App.screen === 'homeScreen');
    assert.equal(await raceCardShown(page), false);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('tuning data: every player\'s attempts, counts and errors go anonymously; turned off, nothing does', async () => {
  const server = standIn();
  const { page, context, errors } = await openGame({ api: API, server });
  const sent = kind => server.tune.flatMap(b => b[kind] || []);
  try {
    const play = async () => {
      await page.evaluate(() => startCampaign(3));
      await page.evaluate(() => App.game.dismissIntro());
      await page.waitForFunction(() => App.game.phase === 'aim');
      // One cast, straight up.
      await page.evaluate(() => { App.game.aim.angle = Math.PI / 2; App.game.fire(); });
      await page.waitForFunction(() => App.game.phase === 'aim' || App.game.phase === 'over' || App.game.phase === 'frenzy');
    };
    // Not a racer. Leave a level partway, from the pause menu: a quit.
    await play();
    await page.evaluate(() => pauseGame());
    await page.locator('#modalActions button', { hasText: 'Quit' }).click();
    await page.waitForFunction(() => App.screen !== 'gameScreen');
    // Then a loss, out of casts, and a script error.
    await play();
    await page.evaluate(() => App.game.lose('shots'));
    await page.waitForFunction(() => !document.getElementById('modal').hidden);
    await page.evaluate(() => setTimeout(() => { throw new Error('tuning test error'); }, 0));
    await page.waitForFunction(() => Tuning.data.errors.length === 1);
    await page.evaluate(() => Tuning.send({ hurry: true }));
    await waitFor(() => sent('attempts').length >= 2 && sent('errors').length >= 1);

    const anon = await page.evaluate(() => Tuning.id(App.player));
    const [quit, lost] = sent('attempts').filter((x, i, all) => all.findIndex(y => y.k === x.k) === i);
    assert.deepEqual([quit.a, quit.mode, quit.level, quit.ended, quit.used, quit.replay], [anon, 'campaign', 3, 'quit', 1, true], 'level 3 was beaten before: a replay');
    assert.deepEqual([lost.ended, lost.used, lost.stars], ['shots', 1, 0]);
    assert.notEqual(quit.k, lost.k, 'each attempt has its own key');
    assert.ok(quit.allowed > 0 && quit.orbsLeft > 0 && quit.secs >= 0, JSON.stringify(quit));
    assert.ok(server.tune.every(b => b.id === undefined && b.key === undefined), 'sent without any racer\'s key');
    const uses = sent('counts').filter(c => c.kind === 'use').map(c => c.what);
    for (const what of ['session', 'site:other', 'play:campaign', 'screen:map']) assert.ok(uses.includes(what), `${what} in ${uses}`);
    const err = sent('errors')[0];
    const release = await page.evaluate(() => TUNING.VERSION);
    assert.deepEqual([err.msg, err.a, err.screen, err.v], ['Uncaught Error: tuning test error', anon, 'gameScreen', release]);
    assert.equal(sent('snapshots')[0].a, anon);

    // Joining the race: the card names the same anonymous id, to link it.
    await page.evaluate(() => { closeModal(); return Race.join(App.player, { global: false }); });
    assert.equal(server.cards.at(-1).anon, anon);

    // Turned off in Settings: nothing more is collected or sent.
    await page.evaluate(() => openSettings());
    await page.locator('.toggle', { hasText: 'Share anonymous play data' }).locator('input').uncheck();
    const before = server.tune.length;
    await play();
    await page.evaluate(() => App.game.lose('shots'));
    await page.waitForFunction(() => !document.getElementById('modal').hidden);
    await page.evaluate(() => Tuning.send({ hurry: true }));
    assert.equal(server.tune.length, before);
    assert.deepEqual(await page.evaluate(() => [Tuning.data.attempts.length, Object.keys(Tuning.data.counts).length]), [0, 0]);
    assert.deepEqual(errors, ['tuning test error']);
  } finally { await context.close(); }
});
