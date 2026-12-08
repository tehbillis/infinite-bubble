'use strict';
// The game in a real browser at phone and desktop sizes: the HUD and the power
// bar must stay inside the window through the usual paths into a level.
//
// Some Android phones count the area behind the navigation bar in 100dvh, which
// once made the page taller than the screen and let it scroll, hiding the HUD
// or the power bar (fixed in fe968dd). The first case recreates that phone by
// serving the stylesheet with 100dvh 48px taller than the window.
//
// Something new arrives in a window of its own before the level card (js/ui.js
// showIntro): it must fit the window, hold the level's intro until it is read,
// and send any powerups it gives down to the power bar.
//
// The last case checks the launcher: banking a powerup must bring up the orb
// pictured in the "next" slot, not the one the powerup had covered.
//
// The win screen's sigil and Moon Task rows open their windows over it, and
// closing one comes back to the win screen as it was. Several sigils swipe.
//
// The game is served from disk through Playwright, with no web server.
// GAME_ROOT=<folder> checks another copy of the game.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = process.env.GAME_ROOT || path.join(__dirname, '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

let browser;
test.before(async () => { browser = await chromium.launch(); });
test.after(async () => { await browser?.close(); });

async function openGame({ width, height, phone, tallDvh = 0, unlocked = 37 }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: phone ? 2.75 : 1, isMobile: phone, hasTouch: phone, serviceWorkers: 'block' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== 'game.test') return route.abort(); // fonts: the fallbacks are fine here
    const file = path.join(ROOT, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    let body = fs.readFileSync(file);
    if (tallDvh && file.endsWith('.css')) body = body.toString().replaceAll('100dvh', `calc(100dvh + ${tallDvh}px)`);
    return route.fulfill({ status: 200, body, contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
  });
  await page.goto('http://game.test/');
  await page.waitForFunction(() => typeof App !== 'undefined' && App.screen === 'playersScreen');
  // A player partway through the campaign (level 37 unless a test says otherwise).
  await page.evaluate(at => {
    const p = Store.addPlayer('Tester', 'leo');
    p.unlocked = at;
    for (let n = 1; n < at; n++) p.levels[n] = { stars: 2, score: 1000 };
    Store.save();
    selectPlayer(p);
  }, unlocked);
  return { page, context, errors };
}

// Two frames: long enough for anything queued with requestAnimationFrame.
const settle = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
const toScreen = async (page, id) => { await page.waitForFunction(s => App.screen === s, id); await settle(page); };

async function assertOnScreen(page, step) {
  const at = await page.evaluate(() => {
    const box = s => document.querySelector(s).getBoundingClientRect();
    return { scroll: document.scrollingElement.scrollTop, hudTop: box('.hud').top, barBottom: box('.powerbar').bottom, height: innerHeight };
  });
  assert.equal(at.scroll, 0, `${step}: the page itself is scrolled by ${at.scroll}px`);
  assert.ok(at.hudTop >= 0, `${step}: the HUD starts ${-at.hudTop}px above the top of the window`);
  assert.ok(at.barBottom <= at.height + 0.5, `${step}: the power bar ends ${at.barBottom - at.height}px below the window`);
}

// A level that brings something new shows it first, in a window that fits the
// screen with its button in view (and a lesson that goes with it, in one of
// its own). Read them: the level card follows.
async function readLesson(page, step) {
  await page.waitForSelector('#modal .lesson-modal', { state: 'visible' });
  for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('modalActions').textContent.includes('Next')); i++) {
    assert.equal(await page.evaluate(() => document.getElementById('introCard').hidden), true, `${step}: the level card is up between lessons`);
    await page.click('#modalActions .btn-primary');
    await page.waitForFunction(() => !document.getElementById('modal').hidden && document.querySelector('#modal .lesson-modal'));
  }
  const at = await page.evaluate(() => {
    const box = s => document.querySelector(s).getBoundingClientRect();
    return { modal: box('#modal .modal'), ok: box('#modalActions .btn-primary'), card: !document.getElementById('introCard').hidden, height: innerHeight, width: innerWidth };
  });
  assert.ok(at.modal.top >= 0 && at.modal.bottom <= at.height + 0.5 && at.modal.right <= at.width + 0.5, `${step}: the lesson window is outside the screen`);
  assert.ok(at.ok.bottom <= at.modal.bottom, `${step}: the lesson's button is scrolled out of view`);
  assert.equal(at.card, false, `${step}: the level card is up behind the lesson`);
  await page.click('#modalActions .btn-primary');
  await page.waitForSelector('#introCard', { state: 'visible' });
  assert.equal(await page.evaluate(() => document.getElementById('modal').hidden), true, `${step}: the lesson window stayed open`);
}

async function playThrough(size) {
  const { page, context, errors } = await openGame(size);
  try {
    // Home -> Play. Level 37 for this player brings a lesson (its sky has
    // familiars and is tall, both still new to this save, and combos arrive
    // here), and so does the next start.
    await page.click('.btn-play', { force: true }); // force: its glow pulses, so it is never "stable"
    await toScreen(page, 'gameScreen');
    await readLesson(page, 'level started from Home');
    await assertOnScreen(page, 'level started from Home');
    await page.evaluate(() => goHome());

    // Star Map -> current level -> Play.
    await page.evaluate(() => openMap());
    await toScreen(page, 'mapScreen');
    await page.click('.node.current', { force: true });
    await page.click('#modalActions .btn-primary');
    await toScreen(page, 'gameScreen');
    await readLesson(page, 'level started from the Star Map');
    await assertOnScreen(page, 'level started from the Star Map');

    // Pause -> Resume.
    await page.click('#pauseButton');
    await page.click('#modalActions .btn-primary');
    await settle(page);
    await assertOnScreen(page, 'after pause and resume');

    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
}

test('phone whose 100dvh includes the navigation bar', () => playThrough({ width: 393, height: 763, phone: true, tallDvh: 48 }));
test('phone', () => playThrough({ width: 393, height: 851, phone: true }));
test('small phone', () => playThrough({ width: 360, height: 640, phone: true }));
test('desktop', () => playThrough({ width: 1280, height: 800, phone: false }));

test('a new powerup: its own window first, the level waits, and the gift flies to the bar', async () => {
  // Level 8 opens the Moon Bomb, with two to try.
  const { page, context, errors } = await openGame({ width: 360, height: 640, phone: true, unlocked: 8 });
  try {
    await page.click('.btn-play', { force: true });
    await toScreen(page, 'gameScreen');
    await page.waitForSelector('#modal .lesson-modal', { state: 'visible' });
    await page.waitForTimeout(400);
    const during = await page.evaluate(() => ({
      kicker: document.getElementById('modalKicker').textContent,
      title: document.getElementById('modalTitle').textContent,
      gift: document.querySelector('#modalBody .lesson-gift')?.textContent,
      demo: !!document.querySelector('#modalBody .lesson-stage canvas'),
      phase: App.game.phase,
      clock: App.game.introT,
      bombs: App.player.powerups.bomb,
    }));
    assert.match(during.kicker, /New powerup/);
    assert.match(during.title, /Moon Bomb/);
    assert.match(during.gift, /2 Moon Bombs to try/);
    assert.equal(during.demo, true, 'the lesson has its picture');
    assert.deepEqual([during.phase, during.clock], ['intro', 0], 'the intro waits while the lesson is up');
    assert.ok(during.bombs >= 2, 'the gift is given when the lesson shows');

    await readLesson(page, 'the Moon Bomb');
    await page.waitForFunction(() => document.getElementById('power-bomb')?.classList.contains('bump'));
    await page.click('.intro-ok');
    await page.waitForFunction(() => App.game.phase === 'aim');
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('banking a powerup brings up the orb pictured in the next slot', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true });
  try {
    await page.click('.btn-play', { force: true });
    await toScreen(page, 'gameScreen');
    await page.evaluate(() => App.game.dismissIntro());
    await page.waitForFunction(() => App.game.phase === 'aim');
    const seen = await page.evaluate(() => {
      const g = App.game;
      // Make the hidden orb and the pictured one different colours.
      g.current = { kind: 'n', color: 0 };
      g.next = { kind: 'n', color: 1 };
      g.loadPowerup('bomb');
      g.swap(); // bank the bomb
      const banked = { launcher: g.current.color, banked: g.banked && g.banked.id, loaded: g.loaded };
      g.swap(); // bring it back: the launcher's orb returns to the next slot
      return { banked, back: { loaded: g.loaded, next: g.next.color, banked: g.banked } };
    });
    assert.deepEqual(seen.banked, { launcher: 1, banked: 'bomb', loaded: null }, 'after banking');
    assert.deepEqual(seen.back, { loaded: 'bomb', next: 1, banked: null }, 'after bringing the bomb back');
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('orbs a wanderer shakes loose pay no hourglass casts and don\'t free the sun', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true });
  try {
    await page.click('.btn-play', { force: true });
    await toScreen(page, 'gameScreen');
    await page.evaluate(() => App.game.dismissIntro());
    await page.waitForFunction(() => App.game.phase === 'aim');
    const seen = await page.evaluate(() => {
      const g = App.game, shots = g.shots;
      g.orbLeaves({ kind: 'n', color: 0, timer: 4, sun: true }, 100, 100, true);
      const shaken = { casts: g.shots - shots, sunFreed: !!g.sunFreed };
      g.orbLeaves({ kind: 'n', color: 0, timer: 4, sun: true }, 100, 100);
      return { shaken, dropped: { casts: g.shots - shots, sunFreed: !!g.sunFreed } };
    });
    assert.deepEqual(seen.shaken, { casts: 0, sunFreed: false }, 'shaken loose');
    assert.deepEqual(seen.dropped, { casts: 3, sunFreed: true }, 'brought down by the player');
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('the win screen: a sigil row opens the sigils to swipe through, a Moon Task row the tasks, and both come back', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true, unlocked: 25 });
  try {
    await page.evaluate(() => {
      const p = App.player;
      Grimoire.check(p); // what this save has already, so only this level's tiers are new
      p.stats.popped = 499; // one short of Starbreaker's first tier
      for (const q of Store.quests(p).list) q.progress = q.goal - 1;
      Store.save();
      startCampaign(25);
    });
    await toScreen(page, 'gameScreen');
    await page.evaluate(() => { closeModal(); onLevelEnd({ won: true, score: 8893, stars: 3, stardust: 20, popped: 26, dropped: 61, maxDrop: 60, freed: 5, bestCombo: 2 }); });
    await page.waitForSelector('#modal .sigil-row', { state: 'visible' });
    assert.equal(await page.textContent('#modalTitle'), 'Victory!');
    assert.ok(await page.isVisible('#modal .moon-row'), 'the finished Moon Task shows on the win screen');

    // Sigils: the first one's page, then a swipe to the next.
    await page.click('#modal .sigil-row');
    const sigils = await page.evaluate(() => ({ dots: document.querySelectorAll('.sigil-dots span').length, title: document.getElementById('modalTitle').textContent, prev: document.querySelector('.sigil-nav.prev').disabled }));
    assert.ok(sigils.dots >= 2, `several sigils were inscribed, but ${sigils.dots} dots show`);
    assert.equal(sigils.prev, true, 'the first sigil has nothing before it');
    const box = await page.locator('.sigil-carousel').boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.8, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, y, { steps: 5 });
    await page.mouse.up();
    const second = await page.textContent('#modalTitle');
    assert.notEqual(second, sigils.title, 'a swipe to the left turns to the next sigil');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.textContent('#modalTitle'), sigils.title, 'the left arrow key turns back');

    // Close: the win screen again, its score counted up in full.
    await page.click('#modalActions .btn-primary');
    assert.equal(await page.textContent('#modalTitle'), 'Victory!');
    assert.equal(await page.textContent('#modal .result-score'), '8,893');
    assert.ok(await page.isVisible('#modalActions >> text=Level 26'), 'the win screen keeps its buttons');

    // The Moon Tasks: claim one there, then back to the win screen.
    await page.click('#modal .moon-row');
    assert.match(await page.textContent('#modalTitle'), /Moon Tasks/);
    const dust = await page.evaluate(() => App.player.stardust);
    await page.click('#modalBody .quest.complete .btn-primary');
    assert.ok(await page.evaluate(d => App.player.stardust > d, dust), 'claiming pays its stardust');
    assert.match(await page.textContent('#modalTitle'), /Moon Tasks/, 'the window stays up after a claim');
    await page.click('#modalActions .btn-primary');
    assert.equal(await page.textContent('#modalTitle'), 'Victory!');

    // And on to the next level, with nothing left waiting underneath.
    await page.click('#modalActions >> text=Level 26');
    await page.waitForFunction(() => App.current.n === 26);
    assert.equal(await page.evaluate(() => ModalState.stack.length), 0);
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});
