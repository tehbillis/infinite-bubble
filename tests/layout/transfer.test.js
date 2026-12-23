'use strict';
// Moving a player to another phone or browser (js/transfer.js), in a real
// browser at phone size: exported from Settings as a code or a file, then
// imported in a fresh browser, where everything they had must arrive. A
// racer's place goes along as a race pass, and the browser that imports it
// races on as them. A race server from before race passes asks the racer to
// leave first, and nothing is exported until the race has let them go.
//
// The game is served as https://game.test, so the page may use the
// clipboard as it does on a phone. A stand-in race server answers at
// https://race.test.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require('playwright');

const ROOT = process.env.GAME_ROOT || path.join(__dirname, '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const GAME = 'https://game.test';
const API = 'https://race.test/';

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

// A stand-in race server: a racer who made one group, and leaving. With
// passes, it makes race passes and lets one be claimed, as server/race does:
// the claim brings the new device's own key, and the old key hears 'moved'.
function standIn({ passes = false } = {}) {
  const server = { up: true, calls: [], key: 'a'.repeat(48), pass: null, moved: null, claims: [] };
  const answer = (route, status, data) => route.fulfill({ status, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': GAME }, body: JSON.stringify(data) });
  server.handle = route => {
    if (!server.up) return route.abort('connectionrefused');
    const r = new URL(route.request().url()).searchParams.get('r');
    server.calls.push(r);
    const body = JSON.parse(route.request().postData() || '{}');
    if (passes && r === 'pass_claim') {
      server.claims.push(body);
      if (!server.pass || body.pass !== server.pass) return answer(route, 409, { ok: false, error: 'pass_used' });
      Object.assign(server, { moved: server.key, key: body.key, pass: null });
      return answer(route, 200, { ok: true, card: { stars: 5, wins: 2, freed: 6, sky: 0 } });
    }
    if (passes && body.key && body.key !== server.key) return answer(route, 401, { ok: false, error: body.key === server.moved ? 'moved' : 'unknown_racer' });
    if (passes && r === 'pass') {
      server.pass = crypto.randomBytes(24).toString('hex');
      return answer(route, 200, { ok: true, pass: server.pass, days: 7 });
    }
    const me = { id: 1, name: 'Willow', sign: 'sagittarius', level: 40, stars: 3, wins: 2, freed: 6, sky: 0, lastStars: 0, lastSky: 0, you: true, owner: true };
    const replies = {
      ping: { week: '2026-W52' }, join: { id: 1, key: 'a'.repeat(48) }, card: {}, tune: { saved: {} }, forget: {},
      groups: { groups: [{ id: 5, name: 'Hollow Oak', owner: true, membersCanShare: false, code: 'K7Q2MX', members: [me, { ...me, id: 2, name: 'Rowan', you: false, owner: false }] }] },
    };
    return route.fulfill({
      status: replies[r] ? 200 : 404, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': GAME },
      body: JSON.stringify(replies[r] ? { ok: true, ...replies[r] } : { ok: false, error: 'no_route' }),
    });
  };
  return server;
}

// A fresh browser (its own storage) at phone size, on the player picker.
async function openGame({ api = '', server = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', acceptDownloads: true });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: GAME });
  await context.addInitScript(`window.IB_RACE_API = ${JSON.stringify(api)};`);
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
  await page.goto(`${GAME}/`);
  await page.waitForFunction(() => typeof App !== 'undefined' && App.screen === 'playersScreen');
  return { page, context, errors };
}

// A player well into the game, with something of everything, on the home screen.
async function addPlayer(page) {
  await page.evaluate(() => {
    const p = Store.addPlayer('Willow', 'sagittarius');
    for (let n = 1; n <= 40; n++) Store.recordWin(p, n, 1 + (n % 3), 1500 + n * 41);
    Object.assign(p, { stardust: 777, theme: 'tarot' });
    Object.assign(p.powerups, { comet: 2, bomb: 3 });
    Object.assign(p.stats, { popped: 3210, dropped: 987, spirits: 144, goldens: 12, bestDrop: 19 });
    p.forge['mystic|K7Q2M'] = 23456;
    p.settings.musicVol = 0.3;
    Grimoire.check(p); // no first-visit greetings in the way
    for (const l of Lessons.list) p.tips[l.id] = true;
    const fest = Seasons.current();
    if (fest) Store.addTokens(p, fest, 12);
    if (fest) Store.festival(p, fest).greeted = true;
    Store.save();
    selectPlayer(p);
  });
  await page.evaluate(() => { if (!document.getElementById('modal').hidden) closeModal(); });
}

// Everything that makes up a player's progress, to compare across browsers.
const progress = page => page.evaluate(() => {
  const p = App.player;
  return JSON.parse(JSON.stringify({
    id: p.id, name: p.name, sign: p.sign, unlocked: p.unlocked, levels: p.levels, stardust: p.stardust, powerups: p.powerups,
    stats: p.stats, theme: p.theme, settings: p.settings, tips: p.tips, forge: p.forge, festivals: p.festivals, sigils: p.sigils,
    stars: Store.totalStars(p), chestBase: p.chestBase, winStreak: p.winStreak,
  }));
});

const modalText = page => page.evaluate(() => document.getElementById('modal').innerText.replace(/\s+/g, ' '));
const button = (page, where, text) => page.locator(`${where} button`, { hasText: text });

async function openExport(page) {
  await page.evaluate(() => openSettings());
  await button(page, '#modalBody', 'Export').click();
}

test('a player exported as a code, or as a file, arrives whole in a fresh browser', async () => {
  const a = await openGame();
  const b = await openGame();
  const c = await openGame();
  try {
    await addPlayer(a.page);
    const before = await progress(a.page);
    await openExport(a.page);
    await a.page.waitForSelector('.transfer-code');
    const code = await a.page.$eval('.transfer-code', t => t.value);
    assert.match(code, /^IBP1\.d\.[\w-]+\.[0-9a-f]{8}$/);
    assert.ok(code.length < 2000, `the code is ${code.length} characters`);
    await a.page.click('.transfer-copy');
    assert.equal(await a.page.evaluate(() => navigator.clipboard.readText()), code, 'Copy puts the code on the clipboard');

    // The file: a download named for the player.
    const [download] = await Promise.all([a.page.waitForEvent('download'), a.page.click('.transfer-save')]);
    assert.match(download.suggestedFilename(), /^infinite-bubble-willow-\d{4}-\d\d-\d\d\.json$/);
    const file = path.join(await download.path());
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(saved.kind, 'infinite-bubble-player');
    assert.equal(saved.player.unlocked, 41);

    // Another browser with nobody in it: import from the player picker, pasted.
    await b.page.evaluate(text => navigator.clipboard.writeText(text), code);
    await b.page.click('.player-import');
    await b.page.click('.transfer-paste');
    await b.page.waitForSelector('.transfer-who');
    const preview = await modalText(b.page);
    for (const bit of ['Import Willow?', 'Sagittarius', 'Level 41', `★ ${before.stars}`, '777']) assert.ok(preview.includes(bit), `the preview shows ${bit}: ${preview}`);
    assert.equal(await b.page.evaluate(() => Store.data.players.length), 0, 'nothing is added before it is confirmed');
    await button(b.page, '#modalActions', 'Import').click();
    await b.page.waitForFunction(() => App.screen === 'homeScreen');
    assert.match(await modalText(b.page), /Welcome back, Willow/);
    assert.deepEqual(await progress(b.page), before);
    assert.equal(await b.page.evaluate(() => JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEY)).players[0].unlocked), 41, 'saved');

    // The same code again: Willow is here already. Keep both, or replace.
    await b.page.evaluate(() => { closeModal(); App.player.stardust = 5; Store.save(); openSettings(); });
    await button(b.page, '#modalBody', 'Import').click();
    await b.page.fill('.transfer-code', code);
    await button(b.page, '#modalActions', 'Import').click();
    await button(b.page, '#modalActions', 'Import').click();
    assert.match(await modalText(b.page), /Willow is already here.*Here now Level 41 .*Importing Level 41/);
    await button(b.page, '#modalActions', 'Replace').click();
    await b.page.waitForFunction(() => /Welcome back/.test(document.getElementById('modalTitle').textContent));
    assert.deepEqual(await b.page.evaluate(() => Store.data.players.map(p => [p.id, p.stardust])), [[before.id, 777]]);

    // A third browser: from the new-player form, with the file.
    await c.page.evaluate(() => openNewPlayer());
    await c.page.click('#importInstead');
    const [chooser] = await Promise.all([c.page.waitForEvent('filechooser'), c.page.click('.transfer-file')]);
    await chooser.setFiles(file);
    await c.page.waitForSelector('.transfer-who');
    await button(c.page, '#modalActions', 'Import').click();
    await c.page.waitForFunction(() => App.screen === 'homeScreen');
    assert.deepEqual(await progress(c.page), before);

    // A code cut short says so, in the window, and adds nobody.
    await c.page.evaluate(() => { closeModal(); importPlayer(); });
    await c.page.fill('.transfer-code', code.slice(0, 300));
    await button(c.page, '#modalActions', 'Import').click();
    await c.page.waitForFunction(() => document.querySelector('#modalBody .form-error').textContent);
    assert.match(await c.page.$eval('#modalBody .form-error', e => e.textContent), /cut short/);
    assert.equal(await c.page.evaluate(() => Store.data.players.length), 1);
    for (const x of [a, b, c]) assert.deepEqual(x.errors, []);
  } finally {
    await Promise.all([a, b, c].map(x => x.context.close()));
  }
});

test('a racer\'s place goes with the export: the browser that imports it races on as them, and the old one stops', async () => {
  const server = standIn({ passes: true });
  const a = await openGame({ api: API, server });
  const b = await openGame({ api: API, server });
  const c = await openGame({ api: API, server });
  try {
    await addPlayer(a.page);
    await a.page.waitForFunction(() => Race.state === 'online');
    await a.page.evaluate(async () => { await Race.join(App.player); await Race.groups(App.player); });

    // The export carries a race pass: no leaving, and the key stays here.
    await openExport(a.page);
    await a.page.waitForSelector('.transfer-code');
    const out = await modalText(a.page);
    for (const bit of ['Your Star Race place goes with it', 'this device stops racing', 'Import it within 7 days']) assert.ok(out.includes(bit), `the export says ${bit}: ${out}`);
    const code = await a.page.$eval('.transfer-code', t => t.value);
    const sent = await a.page.evaluate(async text => (await Transfer.fromCode(text)).player.race, code);
    assert.deepEqual([sent.move, sent.key], [{ id: 1, pass: server.pass }, undefined]);
    assert.equal(code.includes('a'.repeat(48)), false);
    assert.equal(server.calls.includes('forget'), false, 'nobody left the race');
    assert.equal(await a.page.evaluate(() => Race.joined(App.player)), true, 'still racing here until it is imported');

    // B imports while the race can't be reached: the pass waits.
    await b.page.waitForFunction(() => Race.state === 'online');
    await b.page.evaluate(text => navigator.clipboard.writeText(text), code);
    await b.page.click('.player-import');
    await b.page.click('.transfer-paste');
    await b.page.waitForSelector('.transfer-who');
    assert.match(await modalText(b.page), /Their Star Race place comes too/);
    server.up = false;
    await button(b.page, '#modalActions', 'Import').click();
    await b.page.waitForFunction(() => /Welcome back/.test(document.getElementById('modalTitle').textContent));
    assert.match(await modalText(b.page), /can't be reached right now\. Your race place comes across once it can be/);
    const waiting = await b.page.evaluate(() => ({ moving: Race.moving(App.player), key: App.player.race.move.key }));
    assert.equal(waiting.moving, true);
    assert.match(waiting.key, /^[0-9a-f]{48}$/, 'its own key, made and kept before asking');

    // The race is back: the home card takes the place up.
    server.up = true;
    await b.page.evaluate(() => { closeModal(); Race.check(true); });
    await b.page.waitForFunction(() => Race.joined(App.player));
    const there = await b.page.evaluate(() => ({ ...App.player.race }));
    assert.deepEqual([there.id, there.key, there.move, there.stars], [1, waiting.key, undefined, 5]);
    assert.equal(server.key, waiting.key, 'the server knows this browser\'s key now');
    await b.page.waitForFunction(() => document.getElementById('toast').textContent.includes('in the Star Race here now'));
    await b.page.waitForFunction(() => !document.getElementById('raceCard').textContent.includes('Bringing'));

    // A hears it moved the next time it asks, and can join again as someone new.
    await a.page.evaluate(async () => { closeModal(); await refreshRace(App.player, true); renderRaceCard(); });
    assert.deepEqual(await a.page.evaluate(() => [Race.joined(App.player), App.player.race.moved]), [false, true]);
    assert.match(await a.page.$eval('#raceCard', e => e.textContent), /Your race place moved to another device/);
    await a.page.evaluate(() => openRace());
    assert.match(await a.page.$eval('#race', e => e.textContent), /moved to another device with an export/);

    // C has the same code: its pass is used, so C comes without the place.
    await c.page.evaluate(() => importPlayer());
    await c.page.fill('.transfer-code', code);
    await button(c.page, '#modalActions', 'Import').click();
    await button(c.page, '#modalActions', 'Import').click();
    await c.page.waitForFunction(() => /Welcome back/.test(document.getElementById('modalTitle').textContent));
    assert.match(await modalText(c.page), /didn’t come across: it went with a newer export, or was imported already/);
    assert.deepEqual(await c.page.evaluate(() => [Race.joined(App.player), Race.moving(App.player)]), [false, false]);
    for (const x of [a, b, c]) assert.deepEqual(x.errors, []);
  } finally {
    await Promise.all([a, b, c].map(x => x.context.close()));
  }
});

test('with a race server from before race passes, a racer leaves the Star Race before exporting, and nothing goes while the race can\'t be reached', async () => {
  const server = standIn();
  const { page, context, errors } = await openGame({ api: API, server });
  try {
    await addPlayer(page);
    await page.waitForFunction(() => Race.state === 'online');
    await page.evaluate(async () => { await Race.join(App.player); await Race.groups(App.player); });

    await openExport(page);
    await page.waitForFunction(() => /Leave the Star Race first/.test(document.getElementById('modalTitle').textContent));
    assert.ok(server.calls.includes('pass'), 'it asked for a race pass first');
    const warning = await modalText(page);
    for (const bit of ['Leave the Star Race first', 'Willow is in the Star Race', 'You come off every board', 'You leave your groups', '“Hollow Oak” is deleted for everyone in it', 'join the race again on the new device or browser']) {
      assert.ok(warning.includes(bit), `the warning says ${bit}: ${warning}`);
    }
    assert.equal(await page.locator('.transfer-code').count(), 0, 'no code yet');

    // The race can't be reached: still in it, and nothing exported.
    server.up = false;
    await button(page, '#modalActions', 'Leave the race and export').click();
    await button(page, '#modalActions', 'Leave and export').click();
    await page.waitForFunction(() => /Still in the Star Race/.test(document.getElementById('modalTitle').textContent));
    assert.match(await modalText(page), /can't be reached right now.*nothing was exported/);
    assert.equal(await page.evaluate(() => Race.joined(App.player)), true);
    assert.equal(await page.locator('.transfer-code').count(), 0);

    // Back again: it lets them go, and the export follows, without the key.
    server.up = true;
    await button(page, '#modalActions', 'Try again').click();
    await page.waitForSelector('.transfer-code');
    assert.ok(server.calls.includes('forget'));
    assert.equal(await page.evaluate(() => Race.joined(App.player)), false);
    const sent = await page.evaluate(async () => JSON.stringify(await Transfer.fromCode(document.querySelector('.transfer-code').value)));
    assert.equal(sent.includes('a'.repeat(48)), false);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});

test('race data in a game with no race server: the export leaves the place behind, and says so', async () => {
  const { page, context, errors } = await openGame();
  try {
    await addPlayer(page);
    await page.evaluate(() => { Object.assign(Race.ensure(App.player), { id: 3, key: 'c'.repeat(48) }); Store.save(); });
    await openExport(page);
    assert.match(await modalText(page), /A race place stays behind.*can’t reach the race/);
    await button(page, '#modalActions', 'Export without it').click();
    await page.waitForSelector('.transfer-code');
    const sent = await page.evaluate(async () => (await Transfer.fromCode(document.querySelector('.transfer-code').value)).player.race);
    assert.equal(sent.id, undefined);
    assert.equal(sent.key, undefined);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});
