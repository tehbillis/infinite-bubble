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
// A full Astral Chest opens by itself, paid once as it starts: on the win
// screen in its turn (or at once on a tap), or on the home screen if left
// full; and home's two half cards, the Lucky Streak and the chest, fit.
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
    // Home -> Play. Level 37 for this player brings a lesson (its sky is
    // tall, still new to this save), and so does the next start.
    await page.click('#playButton', { force: true }); // force: its glow pulses, so it is never "stable"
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
    await page.click('#playButton', { force: true });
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

test('a new player plays the tutorial first: five skies, each with its lessons and no level card, then level 1', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true, unlocked: 1 });
  try {
    // Whatever the date: no festival greeting in the way.
    await page.evaluate(() => { const f = Seasons.current(); if (f) { Store.festival(App.player, f).greeted = true; App.player.tips.festivals = true; } });
    await page.click('#playButton', { force: true });
    await toScreen(page, 'gameScreen');
    await page.waitForSelector('#modal .lesson-modal', { state: 'visible' });
    const during = await page.evaluate(() => ({
      mode: App.current.mode,
      title: document.getElementById('modalTitle').textContent,
      buttons: [...document.querySelectorAll('#modalActions button')].map(b => b.textContent),
      sky: App.game.board.cells().map(([r, c, o]) => `${r},${c},${o.color}`),
    }));
    assert.equal(during.mode, 'practice');
    assert.match(during.title, /Cast your first orb/);
    assert.equal(during.buttons.length, 2);
    assert.match(during.buttons[0], /^Skip tutorial/);
    assert.match(during.buttons[1], /^Let’s try it out!/);
    assert.deepEqual(during.sky, ['0,0,0', '0,1,0', '0,2,0', '0,9,0', '0,10,0'], 'three of one colour at one end of the top row, two at the other');
    // Each sky: read its lessons, then cast where the game's own hint points until the sky is clear.
    const practise = async step => {
      await page.waitForFunction(s => App.current.mode === 'practice' && App.current.step === s && !document.getElementById('modal').hidden, step);
      const titles = [];
      while (await page.evaluate(() => !document.getElementById('modal').hidden)) {
        titles.push(await page.textContent('#modalTitle'));
        await page.click('#modalActions .btn-primary');
      }
      await page.waitForFunction(() => App.game.phase === 'aim');
      assert.equal(await page.evaluate(() => document.getElementById('introCard').hidden), true, `no level card on tutorial sky ${step}`);
      for (let i = 0; i < 8 && !await page.evaluate(() => App.game.won); i++) {
        await page.evaluate(() => { const g = App.game; g.findHint(); g.aim.angle = g.hint.angle; g.fire(); });
        await page.waitForFunction(() => App.game.won || App.game.phase === 'aim');
      }
      assert.equal(await page.evaluate(() => App.game.won), true, `tutorial sky ${step} cleared`);
      return titles;
    };
    assert.deepEqual(await practise(1), ['Cast your first orb']);
    assert.deepEqual(await practise(2), ['Change your mind?']);
    // The third: a cluster hanging from two orbs, a golden orb in it, and a festival's treasures while one runs.
    const third = await page.waitForFunction(() => App.current.step === 3 && App.game.board.cells().filter(([, , o]) => o.kind === 'star' || o.token).map(([r, c, o]) => `${r},${c}:${o.kind}${o.token ? '+' + o.token : ''}`).join(' ')).then(h => h.jsonValue());
    const festival = await page.evaluate(() => !!Seasons.current());
    assert.equal(third, festival ? '1,6:n+1 2,6:star 3,6:n+5' : '2,6:star');
    assert.deepEqual(await practise(3), festival ? ['Let them fall', 'Golden orbs', 'Festival treasures'] : ['Let them fall', 'Golden orbs']);
    assert.equal(await page.evaluate(() => App.game.maxDrop), 8, 'one cast dropped the lot');
    assert.deepEqual(await practise(4), ['Combos']);
    assert.equal(await page.evaluate(() => App.game.bestCombo), 4, 'a pair a cast: ×1, ×2, ×3, ×4');
    assert.deepEqual(await practise(5), ['Casts to spare']);
    // Its casts to spare pay at the win, then the tutorial is done.
    await page.waitForFunction(() => document.getElementById('modalTitle').textContent.includes('ready'), null, { timeout: 10000 });
    assert.equal(await page.evaluate(() => App.game.score >= App.game.level.starScores[2]), true, 'no misses: three stars');
    await page.click('#modalActions .btn-primary');
    await page.waitForFunction(() => App.current.mode === 'campaign', null, { timeout: 8000 });
    await page.waitForSelector('#introCard', { state: 'visible' });
    const after = await page.evaluate(() => ({ n: App.current.n, practice: App.player.practice, livesKept: App.player.lives === CONFIG.MAX_LIVES, wins: App.player.stats.wins, tokens: Object.values(App.player.festivals).reduce((sum, f) => sum + f.tokens, 0), lesson: !document.getElementById('modal').hidden, targets: !!document.querySelector('#introCard .intro-stars') }));
    assert.deepEqual(after, { n: 1, practice: 5, livesKept: true, wins: 0, tokens: 0, lesson: false, targets: true }, 'level 1 next, with its card (star targets on it) and nothing else, and the tutorial kept nothing');
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('the tutorial can be skipped from any of its lessons: straight to level 1', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true, unlocked: 1 });
  try {
    await page.evaluate(() => { const f = Seasons.current(); if (f) { Store.festival(App.player, f).greeted = true; App.player.tips.festivals = true; } });
    await page.click('#playButton', { force: true });
    await toScreen(page, 'gameScreen');
    await page.waitForSelector('#modal .lesson-modal', { state: 'visible' });
    await page.click('#modalActions button:has-text("Skip tutorial")');
    await page.waitForFunction(() => App.current.mode === 'campaign', null, { timeout: 8000 });
    // Combos are a base of the game: level 1 brings them (the badge shows from the second cast).
    await page.waitForSelector('#modal .lesson-modal', { state: 'visible' });
    assert.equal(await page.textContent('#modalTitle'), 'Combos');
    await readLesson(page, 'level 1 after skipping the tutorial');
    const after = await page.evaluate(() => ({ n: App.current.n, practice: App.player.practice, swap: !!App.player.tips.swap, combo: !!App.player.tips.combo }));
    assert.deepEqual(after, { n: 1, practice: 5, swap: false, combo: true }, 'the rest not met come later, on their levels');
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('skill shots come on a lesson sky before level 11: thread the gap and level 11 follows; skipped, it counts as met', async () => {
  const { page, context, errors } = await openGame({ width: 360, height: 640, phone: true, unlocked: 11 });
  try {
    await page.evaluate(() => { const f = Seasons.current(); if (f) { Store.festival(App.player, f).greeted = true; App.player.tips.festivals = true; } });
    await page.click('#playButton', { force: true });
    await toScreen(page, 'gameScreen');
    await page.waitForSelector('#modal .lesson-modal', { state: 'visible' });
    const at = await page.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      return { title: document.getElementById('modalTitle').textContent, hud: document.getElementById('hudTitle').textContent, sky: App.current.sky,
        modal: box('#modal .modal'), ok: box('#modalActions .btn-primary'), card: !document.getElementById('introCard').hidden, height: innerHeight };
    });
    assert.deepEqual([at.title, at.hud, at.sky, at.card], ['Skill shots', 'Lesson · Skill shots', 'skill', false]);
    assert.ok(at.modal.top >= 0 && at.modal.bottom <= at.height + 0.5 && at.ok.bottom <= at.modal.bottom, 'the lesson window and its button fit the screen');
    assert.match(await page.textContent('#modalActions'), /Skip lesson/);
    await page.click('#modalActions .btn-primary');
    await page.waitForFunction(() => App.game.phase === 'aim');
    await assertOnScreen(page, 'the skill-shot sky');
    // Aim near the line through the gap: it snaps on, threads, and the sky comes down.
    const aim = await page.evaluate(() => {
      const g = App.game; g.threadAim(0); const a = g.threads[0] - 0.03;
      g.updateAim({ x: g.shooterX + Math.cos(a) * 200, y: g.shooterY - Math.sin(a) * 200 });
      const snapped = g.aim.angle === g.threads[0];
      g.fire();
      return snapped;
    });
    assert.ok(aim, 'the aim snaps onto the line through the gap');
    await page.waitForFunction(() => App.current.mode === 'campaign', null, { timeout: 15000 });
    const after = await page.evaluate(() => ({ n: App.current.n, skill: !!App.player.tips.skill, skillShots: App.game.skillShots }));
    assert.deepEqual([after.n, after.skill], [11, true]);
    await readLesson(page, 'level 11 after its lesson sky'); // drops and golden orbs, then the card
    // Another player skips it: straight to level 11, and it does not come again.
    await page.evaluate(() => { App.game.stop(); App.player.tips.skill = false; startCampaign(11); });
    await page.waitForSelector('#modal .lesson-modal', { state: 'visible' });
    await page.click('#modalActions button:has-text("Skip lesson")');
    await page.waitForFunction(() => App.current.mode === 'campaign');
    const next = await page.evaluate(() => !document.getElementById('modal').hidden && document.getElementById('modalTitle').textContent);
    if (next) await readLesson(page, `level 11's own lesson (${next}) after skipping`);
    else await page.waitForSelector('#introCard', { state: 'visible' });
    assert.deepEqual(await page.evaluate(() => [App.current.mode, App.current.n, App.player.tips.skill]), ['campaign', 11, true]);
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('the Star Forge is open from the start, and after level 15 a lesson at home shows the way there', async () => {
  const { page, context, errors } = await openGame({ width: 360, height: 640, phone: true, unlocked: 2 });
  try {
    await toScreen(page, 'homeScreen');
    await page.evaluate(() => { while (!document.getElementById('modal').hidden) closeModal(); });
    assert.equal(await page.evaluate(() => document.getElementById('forgeButton').classList.contains('locked') || !!document.querySelector('#forgeButton .tile-lock')), false, 'no lock on the tile');
    await page.click('#forgeButton', { force: true }); // the home screen's tiles settle in
    await toScreen(page, 'forgeScreen');
    assert.equal(await page.evaluate(() => App.player.tips.forge), undefined, 'a visit before level 16 is not the lesson');
    // Level 15 won: home brings the lesson, with its picture, and its button goes there.
    await page.evaluate(() => {
      const p = App.player;
      p.unlocked = 16;
      for (const l of LESSONS) if (l.id !== 'forge') p.tips[l.id] = true;
      const f = Seasons.current(); if (f) Store.festival(p, f).greeted = true;
      Grimoire.check(p);
      Store.save();
      goHome();
    });
    await page.waitForSelector('#modal .lesson-modal', { state: 'visible', timeout: 8000 });
    const at = await page.evaluate(() => {
      const box = s => document.querySelector(s).getBoundingClientRect();
      return { title: document.getElementById('modalTitle').textContent, demo: !!document.querySelector('#modal canvas.lesson-demo'),
        modal: box('#modal .modal'), ok: box('#modalActions .btn-primary'), ok2: document.querySelector('#modalActions .btn-primary').textContent, height: innerHeight,
        buttons: [...document.querySelectorAll('#modalActions button')].map(b => {
          // Its words' boxes: one line if they all sit within one line's height.
          const rects = [];
          const walk = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
          for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            if (!n.textContent.trim()) continue;
            const r = document.createRange();
            r.selectNodeContents(n);
            rects.push(...[...r.getClientRects()].filter(x => x.width > 0));
          }
          const tall = Math.max(...rects.map(x => x.height));
          const span = Math.max(...rects.map(x => x.bottom)) - Math.min(...rects.map(x => x.top));
          return { text: b.textContent.trim(), bottom: b.getBoundingClientRect().bottom, lines: span < tall * 1.5 ? 1 : 2 };
        }) };
    });
    assert.deepEqual([at.title, at.demo], ['Have you found the Star Forge?', true]);
    assert.ok(at.modal.top >= 0 && at.modal.bottom <= at.height + 0.5 && at.buttons.every(b => b.bottom <= at.modal.bottom), 'the lesson window and its buttons fit the screen');
    assert.match(at.ok2, /Show me/);
    assert.deepEqual(at.buttons.map(b => b.text), ['Another time', 'Show me'], 'it can wait for another time');
    // Side by side where they fit, one above the other where they don't (as
    // with a wider fallback font), but never a label broken over two lines.
    assert.deepEqual(at.buttons.map(b => b.lines), [1, 1], 'each button keeps its words on one line');
    await page.click('#modalActions .btn-primary');
    await toScreen(page, 'forgeScreen');
    assert.equal(await page.evaluate(() => App.player.tips.forge), true);
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('the back button goes back inside the game: a window closes, a screen goes home, a level pauses, and home leaves', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true, unlocked: 25 });
  try {
    const closeAll = () => page.evaluate(() => { while (!document.getElementById('modal').hidden) closeModal(); });
    const kept = () => page.evaluate(() => history.state?.back === 1);
    const settled = want => page.waitForFunction(w => (history.state?.back === 1) === w && !Back.queued && !Back.leaving, want);
    // Back as Android sends it: a step back through history.
    const back = async () => { await page.evaluate(() => history.back()); await page.waitForTimeout(120); await settle(page); };
    await toScreen(page, 'homeScreen');
    // Nothing waiting to greet the player at home (the Grimoire's awakening, a festival, a lesson).
    await page.evaluate(() => {
      const p = App.player, fest = Seasons.current();
      Grimoire.check(p);
      if (fest) Store.festival(p, fest).greeted = true;
      for (const l of LESSONS) p.tips[l.id] = true;
      Store.save();
      closeModal();
      goHome();
    });
    await page.waitForTimeout(1700);
    await closeAll();
    await settled(false);

    // A screen: back is home, and at home nothing more is kept, so back again leaves.
    await page.click('#grimoireStrip');
    await toScreen(page, 'grimoireScreen');
    await settled(true);
    await back();
    assert.equal(await page.evaluate(() => App.screen), 'homeScreen', 'back from the Grimoire is home');
    await settled(false);

    // A window: back closes it. A window over it: back closes just that one.
    await page.evaluate(() => moonTasksModal());
    await settled(true);
    await page.evaluate(() => openModal({ title: 'On top', body: 'A window over the Moon Tasks', over: true }));
    await back();
    assert.match(await page.textContent('#modalTitle'), /Moon Tasks/, 'back closes the window on top, and the one under it comes back');
    await back();
    assert.equal(await page.evaluate(() => document.getElementById('modal').hidden), true, 'back closes the last window');
    await settled(false);
    // Closed by its own button, a window leaves nothing behind for back to take.
    await page.evaluate(() => moonTasksModal());
    await settled(true);
    await page.click('#modalActions .btn-primary');
    await settled(false);

    // A level: back pauses it, and back again resumes.
    await page.evaluate(() => startCampaign(25));
    await toScreen(page, 'gameScreen');
    await closeAll();
    await page.evaluate(() => App.game.dismissIntro());
    await page.waitForFunction(() => App.game.phase === 'aim');
    await settled(true);
    await back();
    assert.equal(await page.textContent('#modalTitle'), 'Paused', 'back in a level pauses it');
    await back();
    assert.deepEqual(await page.evaluate(() => [document.getElementById('modal').hidden, App.game.paused]), [true, false], 'back again resumes');
    assert.equal(await kept(), true, 'still in the level: back has somewhere to go');

    // A window that must be answered stays: the win screen.
    await page.evaluate(() => onLevelEnd({ won: true, score: 900, stars: 2, stardust: 10, popped: 20, dropped: 4, maxDrop: 4, freed: 0, bestCombo: 0 }));
    await page.waitForSelector('#modal .vc-stat');
    await back();
    assert.equal(await page.textContent('#modalTitle'), 'Victory!', 'back leaves the win screen up');
    assert.equal(await kept(), true);
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('a cauldron with brew in it pays out when it tips over, in stardust when your hands are full', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true, unlocked: 101 });
  try {
    await page.evaluate(() => { for (const l of LESSONS) App.player.tips[l.id] = true; closeModal(); startCampaign(101); });
    await toScreen(page, 'gameScreen');
    await page.evaluate(() => { while (!document.getElementById('modal').hidden) closeModal(); App.game.dismissIntro(); });
    await page.waitForFunction(() => App.game.phase === 'aim');
    const got = await page.evaluate(() => {
      const g = App.game, at = g.board.cells().find(([, , o]) => o.kind === 'cauldron');
      if (!at) return null;
      const [r, c, pot] = at, out = {};
      g.loaded = null; g.banked = null;
      pot.charge = 0;
      g.tipCauldrons([[r, c]]);
      out.empty = g.loaded;
      pot.charge = 2;
      g.tipCauldrons([[r, c]]);
      out.first = g.loaded;
      g.tipCauldrons([[r, c]]);
      out.second = g.banked?.id;
      const dust = g.stardust;
      g.tipCauldrons([[r, c]]);
      out.dust = g.stardust - dust;
      return out;
    });
    assert.ok(got, 'level 101 has a cauldron');
    assert.deepEqual(got, { empty: null, first: 'prism', second: 'prism', dust: 20 }, 'empty: nothing; then a Prism to the launcher, one to the bank, then stardust');
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('a cursed orb keeps its eye in flight and lands as a new hex orb', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true, unlocked: 91 });
  try {
    await page.evaluate(() => { for (const l of LESSONS) App.player.tips[l.id] = true; closeModal(); startCampaign(91); });
    await toScreen(page, 'gameScreen');
    await page.evaluate(() => { while (!document.getElementById('modal').hidden) closeModal(); App.game.dismissIntro(); });
    await page.waitForFunction(() => App.game.phase === 'aim');
    // Cursed, in a colour that can't make three where it lands.
    const shot = await page.evaluate(() => {
      const g = App.game;
      for (let i = 0; i < 40; i++) {
        const a = 0.3 + (i * (Math.PI - 0.6)) / 39, tr = g.board.trace(g.shooterX, g.shooterY, a, g.offsetY(), g.traceOpts('n'));
        if (!tr.cell) continue;
        const near = new Set(g.board.neighbors(...tr.cell).map(([r, c]) => g.board.get(r, c)?.color));
        const color = [...g.presentColors()].find(k => !near.has(k));
        if (color === undefined) continue;
        g.current = { kind: 'n', color, cursed: true };
        g.aim.angle = a;
        g.fire();
        return { cell: tr.cell, color, flying: g.proj.cursed };
      }
      return null;
    });
    assert.ok(shot, 'found a spot where the shot pops nothing');
    assert.equal(shot.flying, true, 'the orb in flight is still cursed');
    await page.waitForFunction(() => App.game.phase === 'aim' || App.game.phase === 'over');
    const landed = await page.evaluate(([r, c]) => { const o = App.game.board.get(r, c); return o && { color: o.color, hex: !!o.hex }; }, shot.cell);
    assert.deepEqual(landed, { color: shot.color, hex: true }, 'where it landed, it is a hex orb');
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('banking a powerup brings up the orb pictured in the next slot', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true });
  try {
    await page.click('#playButton', { force: true });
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

test('a Cosmic Charge loads in front of the waiting orb, which keeps its slot and comes up after the powerup', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true, unlocked: 30 });
  try {
    await page.evaluate(() => { for (const l of LESSONS) App.player.tips[l.id] = true; closeModal(); startCampaign(30); });
    await toScreen(page, 'gameScreen');
    await page.evaluate(() => { while (!document.getElementById('modal').hidden) closeModal(); App.game.dismissIntro(); });
    await page.waitForFunction(() => App.game.phase === 'aim');
    // A cast straight up that pops three orbs, with the meter a hair from full.
    const flying = await page.evaluate(() => {
      const g = App.game, b = g.board, [k0, k1] = g.level.palette;
      const same = ([r1, c1], [r2, c2]) => r1 === r2 && c1 === c2;
      g.open = ['bomb'];
      g.meter = 0.999;
      g.aim.angle = Math.PI / 2;
      const land = b.trace(g.shooterX, g.shooterY, g.aim.angle, g.offsetY(), g.traceOpts('n')).cell;
      const touch = b.neighbors(...land).find(([r, c]) => b.get(r, c));
      const beyond = b.neighbors(...touch).find(([r, c]) => b.get(r, c) && !same([r, c], land));
      for (const [r, c] of [touch, beyond]) b.set(r, c, { color: k0, kind: 'n' });
      // The waiting orb's colour stays on the board, so nothing redeals it.
      const keep = b.cells().find(([r, c]) => !same([r, c], touch) && !same([r, c], beyond));
      b.set(keep[0], keep[1], { color: k1, kind: 'n' });
      g.current = { kind: 'n', color: k0 };
      g.next = { kind: 'n', color: k1 };
      g.fire();
      return { waiting: g.waiting().color, expect: k1 };
    });
    assert.equal(flying.waiting, flying.expect, 'in flight, the waiting orb is still waiting');
    await page.waitForFunction(() => App.game.phase === 'aim');
    const seen = await page.evaluate(() => {
      const g = App.game, out = {};
      out.charged = { loaded: g.loaded, waiting: g.waiting().color };
      g.swap(); // bank the charge: the waiting orb comes up to the launcher
      out.banked = { launcher: g.current.color, loaded: g.loaded, banked: g.banked?.id };
      g.swap(); // bring it back: that orb returns to the waiting slot
      out.back = { loaded: g.loaded, waiting: g.waiting().color };
      const behind = g.next.color;
      g.aim.angle = Math.PI / 2;
      g.fire(); // the bomb: the waiting orb comes up, and the one behind it shows
      out.fired = { launcher: g.current.color, waiting: g.waiting().color, behind };
      return out;
    });
    const k1 = flying.expect;
    assert.deepEqual(seen.charged, { loaded: 'bomb', waiting: k1 }, 'the charge is in the launcher, the waiting orb where it was');
    assert.deepEqual(seen.banked, { launcher: k1, loaded: null, banked: 'bomb' }, 'after banking');
    assert.deepEqual(seen.back, { loaded: 'bomb', waiting: k1 }, 'after bringing the charge back');
    assert.deepEqual(seen.fired, { launcher: k1, waiting: seen.fired.behind, behind: seen.fired.behind }, 'after firing the charge');
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('orbs a wanderer shakes loose pay no hourglass casts and don\'t free the sun', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true });
  try {
    await page.click('#playButton', { force: true });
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
    // Enough of everything that whichever tasks the day dealt, they finish (a
    // golden orb and a powerup too: the three tasks can be combo, golden and powerup).
    await page.evaluate(() => { closeModal(); onLevelEnd({ won: true, score: 8893, stars: 3, stardust: 20, popped: 26, dropped: 61, maxDrop: 60, freed: 5, bestCombo: 5, goldens: 1, powerupsUsed: 1 }); });
    await page.waitForSelector('#modal .sigil-row', { state: 'visible' });
    assert.equal(await page.textContent('#modalTitle'), 'Victory!');
    assert.ok(await page.isVisible('#modal .moon-row'), 'the finished Moon Task shows on the win screen');
    // It plays out in turn: the stats wait hidden and the ledger's lines wait to be written in, until a tap shows the rest at once.
    const played = () => page.evaluate(() => ({
      down: document.querySelectorAll('#modal .vc-stat.v-wait').length,
      waiting: document.querySelectorAll('#modal .zoom-wait').length,
      stats: [...document.querySelectorAll('#modal .vc-stat b')].map(b => b.textContent.trim()),
    }));
    const dealt = await played();
    assert.ok(dealt.down >= 3 && dealt.waiting >= 4, `stats hidden and rewards waiting at first: ${JSON.stringify(dealt)}`);
    // The way on looks like the other buttons while the rewards come in (it has the focus all along).
    const onward = () => page.evaluate(() => {
      const b = [...document.querySelectorAll('#modalActions button')].find(x => /Level 26/.test(x.textContent));
      return { cls: b.className, focused: document.activeElement === b };
    });
    const early = await onward();
    assert.ok(/btn-ghost/.test(early.cls) && !/btn-primary/.test(early.cls), `Level 26 is plain while the rewards come in: ${early.cls}`);
    assert.equal(early.focused, true, 'and has the focus, for Enter');
    await page.click('#modal .vc-plate');
    await page.waitForTimeout(700); // the last lines finish writing in
    const shown = await played();
    assert.deepEqual({ down: shown.down, waiting: shown.waiting }, { down: 0, waiting: 0 }, 'a tap shows every stat and writes in every reward');
    assert.equal(await page.$$eval('#modal .c-pick.lit', s => s.length), 3, 'and lights every star won');
    assert.deepEqual(shown.stats.slice(0, 2), ['26', '61'], 'the stats show their numbers in full');
    const sizes = await page.$eval('#modal .vc-stat', s => [s.querySelector('b'), s.querySelector(':scope > span')].map(n => parseFloat(getComputedStyle(n).fontSize)));
    assert.ok(sizes[0] > sizes[1] * 1.3, `a stat's number stands bigger than its label: ${sizes}`);
    assert.deepEqual(await page.$$eval('#modalActions button', bs => bs.map(b => b.textContent.trim())), ['Replay', 'Level 26 ▶', 'Home'], 'a campaign win can be replayed');
    const lit = await onward();
    assert.ok(/btn-primary/.test(lit.cls) && /btn-ripe/.test(lit.cls) && !/btn-ghost/.test(lit.cls), `with every reward in, Level 26 lights up: ${lit.cls}`);
    await page.waitForFunction(() => { const sc = document.getElementById('modalScroll'); return sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2; }, null, { timeout: 2000 });
    const inView = await page.evaluate(() => { const b = document.querySelector('#modalActions .btn-ripe').getBoundingClientRect(); return b.bottom <= document.getElementById('modalScroll').getBoundingClientRect().bottom + 1; });
    assert.ok(inView, 'and the screen scrolls down to it');
    const waiting = () => page.evaluate(() => ({
      sigil: document.querySelector('#modal .sigil-row').classList.contains('claim'),
      moon: document.querySelector('#modal .moon-row').classList.contains('claim'),
      moonSays: document.querySelector('#modal .moon-row').lastElementChild.textContent,
    }));
    const before = await waiting();
    assert.deepEqual([before.sigil, before.moon], [true, true], 'both rows stand out while something waits in them');
    assert.match(before.moonSays, /^Claim \d+/, 'the Moon Task row says how much there is to claim');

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

    // Their stardust waits to be claimed on their pages: a claim makes the tier's tick.
    const owedAtFirst = await page.evaluate(() => Grimoire.owed(App.player));
    assert.ok(owedAtFirst > 0, 'the new tiers owe their stardust until claimed');
    const dustBefore = await page.evaluate(() => App.player.stardust);
    for (let k = 0; k < sigils.dots; k++) {
      while (await page.$('#modalBody .st-claim')) await page.click('#modalBody .st-claim');
      if (k < sigils.dots - 1) await page.keyboard.press('ArrowRight');
    }
    assert.equal(await page.evaluate(() => Grimoire.owed(App.player)), 0, 'every page claimed');
    assert.equal(await page.evaluate(() => App.player.stardust) - dustBefore, owedAtFirst, 'claiming paid what was owed');

    // Close: the win screen again, its score counted up in full, its stars and stats as they were: nothing plays again.
    await page.click('#modalActions .btn-primary');
    assert.equal(await page.textContent('#modalTitle'), 'Victory!');
    const replaying = await page.evaluate(() => [...document.querySelectorAll('#modal .c-pick *, #modal .vc-stat, #modal .v-pic *, #modal .is-first .v-seal')].filter(n => n.getAnimations().length).map(n => n.getAttribute('class')));
    assert.deepEqual(replaying, [], 'back on the win screen, no star, stat or seal plays its entrance again');
    assert.deepEqual((await played()).stats.slice(0, 2), ['26', '61'], 'the stats still show their numbers');
    assert.equal((await waiting()).sigil, false, 'all claimed: the sigil row is a plain one now');
    assert.equal(await page.textContent('#modal .sigil-row > :last-child'), 'Claimed ✓');
    assert.equal(await page.textContent('#modal .vc-plate .v-n'), '8,893');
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
    const after = await waiting();
    assert.notEqual(after.moonSays, before.moonSays, 'the Moon Task row counts the claim');
    if (!after.moon) assert.equal(after.moonSays, 'Claimed ✓');

    // And on to the next level, with nothing left waiting underneath.
    await page.click('#modalActions >> text=Level 26');
    await page.waitForFunction(() => App.current.n === 26);
    assert.equal(await page.evaluate(() => ModalState.stack.length), 0);
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

// A player made here, in place of openGame's, so nothing that one's home
// screen had lined up (a festival greeting, the Grimoire waking) gets in the
// way. have: stars towards the next Astral Chest.
const chestPlayer = (page, { unlocked, have, streak = 0 }) => page.evaluate(([at, have, streak]) => {
  const p = Store.addPlayer('Chests', 'leo');
  p.unlocked = at;
  for (let n = 1; n < at; n++) p.levels[n] = { stars: 2, score: 1000 };
  p.chestBase = Store.totalStars(p) - have;
  p.winStreak = streak;
  for (const l of Lessons.list) if (l.level && l.level < at && l.id !== 'meter' && l.id !== 'streak') p.tips[l.id] = true;
  Grimoire.check(p);
  const f = Seasons.current();
  if (f) { Store.festival(p, f).greeted = true; p.tips.festivals = true; }
  Store.save();
  selectPlayer(p);
}, [unlocked, have, streak]);

test('home: the Lucky Streak and the Astral Chest side by side, and a full chest opens by itself, once', async () => {
  const { page, context, errors } = await openGame({ width: 360, height: 640, phone: true });
  try {
    // Below level 21 the streak card shows too, and says nothing of a meter not yet met.
    await chestPlayer(page, { unlocked: 10, have: 7, streak: 4 });
    // The drawings (the chest, the candelabrum) are measured whole: their parts
    // inside (light meant to spill as the chest opens, gradients and parts
    // drawn only on the win screen, with no box) are left out.
    const row = () => page.evaluate(() => [...document.querySelectorAll('#progressRow > *')].map(c => {
      const box = c.getBoundingClientRect();
      const spill = [...c.querySelectorAll('*')].filter(n => !n.parentElement.closest('.ac-art, .ls-art'))
        .filter(n => n.getBoundingClientRect().right > box.right + 0.5 || n.getBoundingClientRect().left < box.left - 0.5);
      return { cls: c.className, width: Math.round(box.width), spill: spill.length };
    }));
    const cards = await row();
    assert.deepEqual(cards.map(c => c.cls.split(' ').slice(1, 2)[0]), ['streak', 'chest'], 'the streak on the left, the chest on the right');
    assert.ok(cards.every(c => c.width < 170 && !c.spill), `two half cards, nothing spilling out: ${JSON.stringify(cards)}`);
    const says = await page.textContent('#progressRow .streak'); // its count is on the seal (and said for screen readers)
    assert.ok(/4 wins/.test(says) && !/Meter|Charge/.test(says), `the streak counts, with no meter: ${says}`);
    assert.equal(await page.textContent('#progressRow .chest .prog-sub'), '7/15 ★');

    // Full: no button. It waits a moment, then opens by itself, paid as it starts.
    await page.evaluate(() => { const p = App.player; p.chestBase = Store.totalStars(p) - CONFIG.STAR_CHEST; Store.save(); renderHome(); });
    assert.equal(await page.$('#progressRow button'), null, 'nothing to tap to claim it');
    const dust = await page.evaluate(() => App.player.stardust);
    await page.waitForSelector('#progressRow .astral-chest.opening', { timeout: 4000 });
    const paid = await page.evaluate(() => ({ dust: App.player.stardust, opened: App.player.chestsOpened, ready: Store.chest(App.player).ready }));
    assert.ok(paid.dust > dust && paid.opened === 1 && !paid.ready, `paid as it starts to open: ${JSON.stringify(paid)}`);
    // Home drawn again as it opens keeps its card, and nothing opens twice.
    await page.evaluate(() => { renderHome(); renderHome(); });
    await page.waitForSelector('#progressRow .astral-chest.open', { timeout: 4000 });
    assert.ok(await page.isVisible('#progressRow .chest-loot .reward-chip'), 'its rewards show in the card');
    assert.ok((await row()).every(c => !c.spill), 'and fit it');
    assert.equal(await page.evaluate(() => App.player.chestsOpened), 1);
    // Then the card shows the next chest filling.
    await page.waitForSelector('#progressRow .chest-meter', { timeout: 7000 });
    assert.equal(await page.textContent('#progressRow .chest .prog-sub'), '0/15 ★');
    assert.equal(await page.evaluate(() => App.player.chestsOpened), 1);
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});

test('the win screen: a chest the stars fill opens by itself in its turn, at once on a tap, or on home if left first', async () => {
  const { page, context, errors } = await openGame({ width: 393, height: 851, phone: true });
  const win = n => page.evaluate(n => {
    startCampaign(n);
    closeModal();
    onLevelEnd({ won: true, score: 8893, stars: 3, stardust: 20, popped: 26, dropped: 61, maxDrop: 60, freed: 5, bestCombo: 5 });
  }, n);
  try {
    // Left before the chest's turn: nothing is paid yet, and home opens it.
    await chestPlayer(page, { unlocked: 25, have: 13 });
    await win(25);
    await page.waitForSelector('#modal .astral-row');
    await page.click('#modalActions >> text=Home');
    await toScreen(page, 'homeScreen');
    assert.equal(await page.evaluate(() => App.player.chestsOpened), 0, 'nothing paid on the way out');
    await page.waitForSelector('#progressRow .astral-chest.open', { timeout: 6000 });
    assert.equal(await page.evaluate(() => App.player.chestsOpened), 1, 'opened on home instead');

    // A tap for everything now: the chest is open, its rewards out, and no button to claim them.
    await page.evaluate(() => { const p = App.player; p.chestBase = Store.totalStars(p) - 13; Store.save(); });
    await win(26);
    await page.waitForSelector('#modal .astral-row');
    await page.click('#modal .vc-plate');
    await page.waitForSelector('#modal .astral-row.opened .chest-prize .reward-chip', { state: 'visible' });
    const shown = await page.evaluate(() => ({
      opened: App.player.chestsOpened,
      chest: document.querySelector('#modal .astral-row .astral-chest').className,
      title: document.querySelector('#modal .chest-prize .chest-title').textContent,
      buttons: document.querySelectorAll('#modal .astral-row button').length,
    }));
    assert.deepEqual(shown, { opened: 2, chest: 'astral-chest open', title: 'Astral Chest opened!', buttons: 0 });

    // In its turn: the bar fills, the chest wakes, then opens by itself, paid as it starts.
    await page.evaluate(() => { const p = App.player; p.chestBase = Store.totalStars(p) - 13; Store.save(); });
    await win(27);
    await page.waitForSelector('#modal .astral-row.ready', { timeout: 15000 });
    await page.waitForSelector('#modal .astral-row .astral-chest.opening', { timeout: 3000 });
    assert.equal(await page.evaluate(() => App.player.chestsOpened), 3, 'paid as it starts to open');
    await page.waitForSelector('#modal .chest-prize:not(.loot-wait) .reward-chip', { timeout: 4000 });
    assert.equal(await page.textContent('#modal .chest-prize .chest-title'), 'Grand Astral Chest opened!', 'every third is a grand one');
    assert.deepEqual(errors, [], 'script errors on the page');
  } finally {
    await context.close();
  }
});
