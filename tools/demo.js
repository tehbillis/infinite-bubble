'use strict';
// Records the README's moving pictures frame by frame, so they are as sharp
// and smooth as the game itself: the gameplay demo, .github/media/gameplay.avif,
// and the lesson pictures in How to Play, .github/media/lessons/*.avif.
//
//   node tools/demo.js                  record and encode the gameplay demo
//   node tools/demo.js --dry            play it through fast, without pictures
//   options: --level 140 --seed 54 --casts 12 --crf 24 --date 2027-05-20
//   node tools/demo.js --lessons        record the README's lesson pictures
//   node tools/demo.js --lessons aim    just these ones
//   node tools/demo.js --still          the README's picture of a level, .github/media/play.webp
//   options: --level 338 --seed 1 --aim 1.2 (radians, 1.57 straight up)
//   node tools/demo.js --screens        the README's screenshots: home, map, grimoire,
//                                       forge and race .webp, and themes.webp
//   node tools/demo.js --screens home   just these ones
//   --keep                              keep the frames, in the system's temp folder
//   --frames DIR                        put them here instead (it is emptied first)
//
// Needs ffmpeg with libaom-av1 for the encoding.
//
// The page runs on a virtual clock: requestAnimationFrame and performance.now
// only move when this script steps them, 1/60 s at a time, and CSS
// animations are held to the same clock. However slow a screenshot is, every
// frame is exactly 1/30 s after the last, so the motion is even. The phone is
// 390 x 844 at 2x (the game draws its canvas at up to 2x), and each frame is
// saved as a lossless PNG.
//
// The casts are chosen by the game's own move rating (js/solver.js), on a
// seeded Math.random, so a seed always plays the same way: --dry shows how a
// seed goes in a few seconds. Seed 54 frees all six familiars of level 140
// in eight casts. Each cast is aimed the way a finger does it: down a little
// off the mark, a drag onto it, a beat to show the path, then release. A win
// plays out with a tap to hurry the leftover casts into shooting stars.
//
// The day is one with a full moon and no festival, so no seasonal snow or
// tokens date the demo.
//
// A lesson picture is one loop of its scene (js/lessons.js), in its gilded
// frame from the lesson window, at the 2x the game draws it at. The sky's
// twinkles, the launcher's ring and the frame's stars run on a clock of their
// own that doesn't loop with the scene, so the clip's last moments fade into
// its first: the scene is at the same point in both, and only those drift.
//
// It is encoded as an animated AVIF: AV1 predicts each frame from the last,
// so it stays small at a high quality where an animated WebP or GIF, which
// redraw whatever moves in every frame, would be several times the size or
// smeared. It is 10-bit, so the dark sky's gradients don't band. The clip
// opens on the full board, as a still picture of it should, and ends on the
// orbs arriving, so it loops without a seam; the win's fireworks fade into
// that empty sky.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const LEVEL = Number(arg('level', 140));
const SEED = Number(arg('seed', 54));
const CASTS = Number(arg('casts', 12));
const CRF = Number(arg('crf', 24)); // AV1 quality: lower is better and bigger
const DATE = arg('date', '2027-05-20');
const DRY = process.argv.includes('--dry');
const MEDIA = path.join(ROOT, '.github', 'media');
const FRAMES = path.resolve(arg('frames', path.join(os.tmpdir(), 'infinite-bubble-demo'))); // emptied first
const FPS = 30;
const STEPS = 2; // game updates per frame: 60 Hz
const FADE = 0.3; // seconds of the fireworks fading into the empty sky
// --lessons, then any lesson ids: by default those in the README (How to Play
// and Special orbs).
const README_LESSONS = ['aim', 'swap', 'bomb', 'comet', 'prism', 'ball', 'stones', 'crystal', 'locks', 'veil', 'shift', 'timer', 'hex', 'cauldron', 'mirror', 'shade', 'wander', 'eclipse'];
const LESSONS_ARG = process.argv.indexOf('--lessons');
const LESSON_IDS = LESSONS_ARG < 0 ? null : process.argv.slice(LESSONS_ARG + 1).filter(a => /^[a-z]+$/.test(a));
const LESSON_FADE = 0.4; // seconds of a lesson's end fading into its start
const STILL = process.argv.includes('--still');
const SCREENS_ARG = process.argv.indexOf('--screens');
const SCREEN_IDS = SCREENS_ARG < 0 ? null : process.argv.slice(SCREENS_ARG + 1).filter(a => /^[a-z]+$/.test(a));
// The screenshots' day: Yule's festival on its way, and a Monday's race week under way.
const SCREENS_DATE = arg('date', '2026-12-08');
const RACE_API = 'http://race.test/';

// Installed before the game's scripts: the virtual clock and a seeded random.
function virtualTime(seed) {
  let now = 0, id = 0, queue = [];
  performance.now = () => now;
  window.requestAnimationFrame = cb => { queue.push([++id, cb]); return id; };
  window.cancelAnimationFrame = n => { queue = queue.filter(([k]) => k !== n); };
  let s = seed >>> 0; // mulberry32
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const born = new WeakMap();
  window.__demo = {
    step(ms) {
      now += ms;
      const run = queue;
      queue = [];
      for (const [, cb] of run) cb(now);
      // CSS animations (the HUD's bumps) on the same clock.
      for (const a of document.getAnimations()) {
        if (!born.has(a)) born.set(a, now - (a.currentTime || 0));
        a.pause();
        a.currentTime = now - born.get(a);
      }
    },
  };
}

// Runs in the page: the best cast for what is in the launcher (a powerup, or
// the orb in hand or the next one after a swap), rated by what it pops and
// drops on a copy of the board. Straighter casts win ties.
function planCast() {
  const g = App.game, off = g.offsetY();
  const options = g.loaded ? [[g.loaded, null, false]] : [['n', g.current.color, false], ['n', g.next.color, true]];
  let best = null;
  for (const [kind, color, swap] of options) {
    for (let i = 0; i < 160; i++) {
      const a = 0.2 + (Math.PI - 0.4) * (i / 159);
      const tr = g.board.trace(g.shooterX, g.shooterY, a, off, g.traceOpts(kind));
      if (!tr.cell && kind !== 'comet') continue;
      const b = g.board.clone();
      let popped;
      if (kind === 'comet') popped = tr.hits || [];
      else if (kind === 'bomb') {
        const x = b.x(...tr.cell), y = b.y(tr.cell[0]);
        popped = b.cells().filter(([r, c]) => Math.hypot(b.x(r, c) - x, b.y(r) - y) <= GRID.D * 2.25).map(([r, c]) => [r, c]);
      } else {
        const [r, c] = tr.cell;
        const colors = kind === 'prism' ? [...new Set(b.neighbors(r, c).map(([p, q]) => b.get(p, q)).filter(o => o && o.color >= 0).map(o => o.color))] : [color];
        const seen = new Map();
        for (const k of colors) {
          b.set(r, c, { color: k, kind: 'n' });
          const grp = b.group(r, c);
          if (grp.length >= 3) for (const cell of grp) seen.set(cell[0] * 64 + cell[1], cell);
        }
        popped = [...seen.values()].filter(([p, q]) => kind !== 'n' || !['stone', 'spirit'].includes(b.get(p, q)?.kind));
      }
      b.remove(popped);
      const fell = b.floating();
      const spirits = [...popped, ...fell].filter(([p, q]) => g.board.get(p, q)?.kind === 'spirit').length;
      const value = popped.length + fell.length * 1.6 + spirits * 8 - (tr.points.length - 2) * 0.15 - (swap ? 0.6 : 0);
      if (!best || value > best.value + 1e-6) best = { value, angle: a, swap, pops: popped.length + fell.length };
    }
  }
  return best;
}

// Runs in the page once the level has begun.
function setUp() {
  App.game.hooks.onEnd = () => {}; // no win window over the last frames
  App.game.dismissIntro();
  $('introCard').hidden = true;
  // The nebulae drift too slowly to see in a clip this short, but they nudge
  // every pixel of the sky each frame, which the encoder must then keep
  // redrawing: stamp them into the sky where they are and hold them there.
  const L = Sky.layers, sw = L.base.width, sh = L.base.height, t = Sky.t;
  const g = L.base.getContext('2d');
  g.globalCompositeOperation = 'lighter';
  L.nebulae.forEach((img, i) => { // as Sky.draw places them
    const nx = sw * (0.25 + 0.5 * Math.sin(t * 0.03 + i * 2.1) * 0.6 + i * 0.25);
    const ny = sh * (0.3 + 0.25 * Math.cos(t * 0.025 + i * 1.7) + i * 0.15);
    const rad = Math.max(sw, sh) * (0.35 + 0.08 * Math.sin(t * 0.1 + i));
    g.drawImage(img, nx - rad, ny - rad, rad * 2, rad * 2);
  });
  L.nebulae = [];
}

async function record(page) {
  const step = () => page.evaluate(n => { for (let i = 0; i < n; i++) window.__demo.step(1000 / 60); }, STEPS);
  let frame = 0;
  const shoot = async () => {
    await step();
    if (!DRY) await page.screenshot({ path: framePath(FRAMES, frame) });
    frame++;
  };
  const hold = async sec => { for (let i = Math.round(sec * FPS); i > 0; i--) await shoot(); };
  const game = fn => page.evaluate(fn);

  // A player who has reached the level, with every lesson read and a few
  // powerups in the bag. The sky settles on the home screen first.
  await page.evaluate(n => {
    const p = Store.addPlayer('Demo', 'leo');
    p.unlocked = n;
    for (let k = 1; k < n; k++) p.levels[k] = { stars: 3, score: 1000 };
    p.powerups = { comet: 2, bomb: 3, prism: 1, crystal: 2 };
    Object.assign(p.settings, { sound: false, music: false, hints: false });
    for (const l of LESSONS) p.tips[l.id] = true;
    Store.save();
    selectPlayer(p);
    Sprites.cache.clear(); // baked again with the webfonts in
  }, LEVEL);
  for (let i = 0; i < 60; i++) await step();

  // Into the level with its card skipped: the orbs arrive, then a beat.
  await page.evaluate(n => { closeModal(); startCampaign(n); closeModal(); }, LEVEL);
  await game(setUp);
  await hold(1.4);
  const opening = frame; // the full board: the clip starts here

  let angle = Math.PI / 2;
  const pops = [];
  for (let cast = 0; cast < CASTS; cast++) {
    const plan = await game(planCast);
    if (!plan) break;
    if (plan.swap) {
      await game(() => App.game.swap());
      await hold(0.45);
    }
    // Finger down a little off the mark, drag onto it, hold, let go.
    const from = plan.angle + (plan.angle > Math.PI / 2 ? -1 : 1) * (0.22 + Math.abs(plan.angle - angle) * 0.15);
    const drag = 0.4, rest = 0.25;
    for (let i = 0, n = Math.round(drag * FPS); i <= n; i++) {
      const k = i / n, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      await page.evaluate(a => { const g = App.game; g.aim.down = true; g.aim.valid = true; g.aim.angle = a; g.idleT = 0; }, from + (plan.angle - from) * e);
      await shoot();
    }
    await hold(rest);
    await game(() => { const g = App.game; g.aim.down = false; g.fire(); g.aim.valid = false; });
    angle = plan.angle;
    // The flight, the pops and the falls.
    for (let i = 0; await game(() => App.game.phase === 'fly' || App.game.phase === 'settle'); i++) {
      if (i > 8 * FPS) throw new Error(`cast ${cast + 1} never settled`);
      await shoot();
    }
    pops.push(plan.pops);
    if (await game(() => App.game.won)) break;
    await hold(0.4);
  }
  const won = await game(() => App.game.won);
  if (won) {
    // The banner and the tumble, then a tap to hurry the leftover casts into
    // the sky as shooting stars, and the fireworks.
    await hold(1.3);
    await game(() => { App.game.frenzyFast = true; });
    for (let i = 0; await game(() => App.game.phase === 'frenzy'); i++) {
      if (i > 10 * FPS) throw new Error('the win never ended');
      await shoot();
    }
    await hold(1);
  } else await hold(0.3);
  const end = await game(() => ({ score: App.game.score, freed: App.game.freed }));
  console.log(`level ${LEVEL}, seed ${SEED}: ${won ? 'won' : 'not won'} in ${pops.length} casts (orbs per cast: ${pops.join(' ')}), score ${end.score}, freed ${end.freed}, ${(frame / FPS).toFixed(1)} s`);
  return { frames: frame, opening };
}

const framePath = (dir, n) => path.join(dir, `${String(n).padStart(4, '0')}.png`);

// The README's picture of a level: a player who has reached it, the orbs
// arrived, the launcher aimed and its guide showing, as a 540-wide WebP.
async function still(page) {
  const step = () => page.evaluate(() => window.__demo.step(1000 / 60));
  const hold = async sec => { for (let i = Math.round(sec * 60); i > 0; i--) await step(); };
  await page.evaluate(n => {
    const p = Store.addPlayer('Demo', 'leo');
    p.unlocked = n;
    for (let k = 1; k < n; k++) p.levels[k] = { stars: 3, score: 1000 };
    p.powerups = { comet: 2, bomb: 3, prism: 1, crystal: 2 };
    Object.assign(p.settings, { sound: false, music: false, hints: false });
    for (const l of LESSONS) p.tips[l.id] = true;
    Store.save();
    selectPlayer(p);
    Sprites.cache.clear(); // baked again with the webfonts in
  }, LEVEL);
  await hold(1);
  await page.evaluate(n => { closeModal(); startCampaign(n); closeModal(); }, LEVEL);
  await page.evaluate(setUp);
  await hold(2.2);
  await page.evaluate(a => { const g = App.game; g.aim.down = true; g.aim.valid = true; g.aim.angle = a; g.idleT = 0; }, Number(arg('aim', 1.2)));
  await hold(0.5);
  const png = path.join(FRAMES, 'still.png'), out = path.join(MEDIA, 'play.webp');
  await page.screenshot({ path: png });
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', png, '-vf', 'scale=540:-1:flags=lanczos', '-c:v', 'libwebp', '-quality', '88', out], { stdio: 'inherit' });
  console.log(`${path.relative(ROOT, out)}: level ${LEVEL}, ${(fs.statSync(out).size / 1e3).toFixed(0)} KB`);
}

// A stand-in Star Race server for the race screenshot: a group of two, its
// board and its Together ladder part way up. No real server is asked.
function raceStandIn(route) {
  const body = JSON.parse(route.request().postData() || '{}');
  const r = new URL(route.request().url()).searchParams.get('r');
  const week = body.week || '2026-W50';
  const racer = (id, name, sign, more) => ({ id, name, sign, level: 72, stars: 0, wins: 0, freed: 0, sky: 0, lastStars: 0, lastSky: 0, you: false, owner: false, ...more });
  const me = racer(1, 'Willis', 'capricorn', { level: 72, stars: 21, wins: 9, freed: 64, sky: 18400, you: true, owner: true });
  const rowan = racer(2, 'Rowan', 'aquarius', { level: 118, stars: 34, wins: 15, freed: 125, sky: 22150, lastStars: 41 });
  const replies = {
    ping: { week },
    card: {},
    tune: { saved: {} },
    groups: { groups: [{ id: 5, name: 'Hollow Oak', owner: true, membersCanShare: true, code: 'K7Q2MX', members: [rowan, me] }] },
    board: {
      board: {
        week,
        stars: { top: [racer(9, 'Juniper', 'pisces', { value: 58 }), racer(2, 'Rowan', 'aquarius', { value: 34 }), racer(7, 'Ash', 'virgo', { value: 27 })].map((x, i) => ({ ...x, rank: i + 1 })), you: { value: 21, rank: 6 } },
        sky: { top: [], you: { value: 18400, rank: 4 } },
        level: { top: [], you: { value: 72, rank: 11 } },
        totals: { racers: 24, stars: 412, wins: 196, freed: 1480, allTime: 31 },
      },
    },
  };
  return route.fulfill({
    status: replies[r] ? 200 : 404,
    contentType: 'application/json',
    headers: { 'Access-Control-Allow-Origin': 'http://game.test' },
    body: JSON.stringify(replies[r] ? { ok: true, ...replies[r] } : { ok: false, error: 'no_route' }),
  });
}

// The README's screenshots, each a 540-wide WebP of the phone's screen, and
// themes.webp: the top of one level in four decks, side by side.
async function screens(page) {
  const step = () => page.evaluate(() => window.__demo.step(1000 / 60));
  const hold = async sec => { for (let i = Math.round(sec * 60); i > 0; i--) await step(); };
  const webp = (png, out, width = 540) => {
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', png, '-vf', `scale=${width}:-1:flags=lanczos`, '-c:v', 'libwebp', '-quality', '88', out], { stdio: 'inherit' });
    console.log(`${path.relative(ROOT, out)}: ${(fs.statSync(out).size / 1e3).toFixed(0)} KB`);
  };
  // A player well into the campaign: level 72 (Scorpio), a full Lucky Streak,
  // an Astral Chest part full, a few sigils inscribed, in the race's group.
  await page.evaluate(() => {
    const p = Store.addPlayer('Willis', 'capricorn');
    p.unlocked = 72;
    for (let k = 1; k < 72; k++) p.levels[k] = { stars: k % 7 === 3 ? 2 : 3, score: 1000 };
    p.chestBase = Store.totalStars(p) - 9;
    p.winStreak = 3;
    p.stardust = 240;
    p.powerups = { comet: 2, bomb: 3, prism: 1, crystal: 2 };
    Object.assign(p.stats, { spirits: 212, popped: 6240, dropped: 1830, wins: 71, goldens: 64, bestChain: 9, bestCombo: 5, bestDrop: 22, bestStreak: 6, moons: 2, bestDaily: 4, moonTasks: 5 });
    Object.assign(p.settings, { sound: false, music: false, hints: false });
    for (const l of LESSONS) p.tips[l.id] = true;
    Grimoire.check(p);
    const fest = Seasons.current();
    if (fest) Store.festival(p, fest).greeted = true;
    Object.assign(Race.ensure(p), { id: 1, key: 'a'.repeat(48), global: true });
    Store.save();
    selectPlayer(p);
    Sprites.cache.clear(); // baked again with the webfonts in
  });
  await page.waitForFunction(() => Race.state !== 'checking', null, { polling: 50 });
  await hold(0.5);
  await page.evaluate(() => { while (modalOpen()) closeModal(); });
  const want = id => !SCREEN_IDS.length || SCREEN_IDS.includes(id);
  const shoot = async (id, open, settle = 1.2) => {
    if (!want(id)) return;
    await page.evaluate(open);
    if (id === 'race') await page.waitForFunction(() => document.querySelector('#raceScreen .race-group, #raceScreen .race-together'), null, { polling: 50 });
    await hold(settle);
    await page.evaluate(() => { while (modalOpen()) closeModal(); });
    const png = path.join(FRAMES, `${id}.png`);
    await page.screenshot({ path: png });
    webp(png, path.join(MEDIA, `${id}.webp`));
  };
  await shoot('home', () => { showScreen('homeScreen'); renderHome(); window.scrollTo(0, 0); }, 1.6);
  await shoot('map', () => openMap());
  await shoot('grimoire', () => openGrimoire());
  await shoot('forge', () => openForge());
  await shoot('race', () => openRace(), 1.5);
  if (!want('themes')) return;
  // Level 60, the Full Moon in Virgo, in four decks: the top of the screen,
  // on the gameplay demo's day, with no festival on the orbs or in the bar.
  await page.goto(`http://game.test/?date=${DATE}`);
  await page.waitForFunction(() => typeof App !== 'undefined' && App.screen === 'playersScreen', null, { polling: 50 });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => { selectPlayer(Store.findPlayer('Willis')); while (modalOpen()) closeModal(); });
  await hold(0.5);
  const parts = [];
  for (const id of ['zodiac', 'haunted', 'tarot', 'bloodmoon']) {
    await page.evaluate(id => {
      const p = App.player;
      if (!THEMES[id]) throw new Error(`no theme ${id}`);
      p.theme = id;
      Store.save();
      applyPlayerSettings();
      Sprites.cache.clear();
      showScreen('homeScreen');
      startCampaign(60);
      closeModal();
    }, id);
    await page.evaluate(setUp);
    await hold(2.2);
    const png = path.join(FRAMES, `theme-${id}.png`);
    await page.screenshot({ path: png, clip: { x: 0, y: 0, width: 390, height: 571 } });
    parts.push(png);
    await page.evaluate(() => { App.game.hooks.onEnd = () => {}; App.game.stop?.(); showScreen('homeScreen'); });
  }
  const out = path.join(MEDIA, 'themes.webp');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...parts.flatMap(f => ['-i', f]), '-filter_complex', `${parts.map((_, i) => `[${i}:v]scale=360:527:flags=lanczos[s${i}]`).join(';')};${parts.map((_, i) => `[s${i}]`).join('')}hstack=inputs=${parts.length}`, '-c:v', 'libwebp', '-quality', '88', out], { stdio: 'inherit' });
  console.log(`${path.relative(ROOT, out)}: ${(fs.statSync(out).size / 1e3).toFixed(0)} KB`);
}

// The lesson pictures: each lesson's window opened in turn, and its picture
// recorded from LESSON_FADE seconds before the end of its loop for one loop
// more. That first stretch is recorded twice, the scene at the same point
// both times, and the encoder fades the second into the first.
async function recordLessons(page) {
  const step = () => page.evaluate(ms => window.__demo.step(ms), 1000 / FPS);
  const hold = async sec => { for (let i = Math.round(sec * FPS); i > 0; i--) await step(); };
  await page.evaluate(() => {
    const p = Store.addPlayer('Demo', 'leo');
    Object.assign(p.settings, { sound: false, music: false });
    for (const l of LESSONS) p.tips[l.id] = true;
    Store.save();
    selectPlayer(p);
  });
  await hold(1.5);
  await page.evaluate(() => { while (modalOpen()) closeModal(); });
  await hold(0.6);

  const takes = [];
  for (const id of LESSON_IDS.length ? LESSON_IDS : README_LESSONS) {
    const len = await page.evaluate(id => {
      const lesson = Lessons.get(id);
      if (!lesson) throw new Error(`no lesson ${id}`);
      lessonWindow(lesson);
      return SCENES[id]?.len;
    }, id);
    if (!len) throw new Error(`lesson ${id} has no picture`);
    await hold(1.2); // the window settles in
    await page.waitForFunction(() => Demos.byCanvas.get(document.querySelector('#modal .lesson-demo'))?.visible, null, { polling: 50 });
    // The frame around the picture, its stars and a little of the card, in
    // whole CSS pixels: every picture the same size, with even sides at 2x.
    const box = await page.evaluate(() => {
      const r = document.querySelector('#modal .lesson-stage').getBoundingClientRect();
      return { x: Math.round(r.left) - 10, y: Math.round(r.top) - 10, width: Math.round(r.width) + 20, height: Math.round(r.height) + 20 };
    });
    // The next step draws the scene at LESSON_FADE before its end.
    await page.evaluate(([len, fade, fps]) => {
      const e = Demos.byCanvas.get(document.querySelector('#modal .lesson-demo'));
      e.t0 = (performance.now() + 1000 / fps) / 1000 - (len - fade) - 1e-6;
    }, [len, LESSON_FADE, FPS]);
    const dir = path.join(FRAMES, id);
    fs.mkdirSync(dir, { recursive: true });
    const frames = Math.round((len + LESSON_FADE) * FPS);
    for (let f = 0; f < frames; f++) {
      await step();
      await page.screenshot({ path: framePath(dir, f), clip: box });
    }
    takes.push({ id, dir, frames, opening: Math.round(LESSON_FADE * FPS), fade: LESSON_FADE });
    await page.evaluate(() => closeModal());
    await hold(0.6);
    console.log(`${id}: ${len} s, ${box.width * 2} x ${box.height * 2}`);
  }
  return takes;
}

// The frames from `opening` to the end, their last `fade` seconds fading
// into the first frames, up to `opening`: from there the clip goes on
// where it began, so it loops without a seam.
function encode({ dir, frames, opening, fade }, out) {
  const input = path.join(dir, '%04d.png');
  const xfade = `xfade=transition=fade:duration=${fade}:offset=${((frames - opening) / FPS - fade).toFixed(4)}`;
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-framerate', String(FPS), '-start_number', String(opening), '-i', input,
    '-framerate', String(FPS), '-i', input,
    '-filter_complex', [
      '[0:v]format=gbrp[play]',
      `[1:v]trim=end_frame=${opening},setpts=PTS-STARTPTS,format=gbrp[arrive]`,
      `[play][arrive]${xfade},scale=out_color_matrix=bt709:out_range=pc:flags=accurate_rnd+full_chroma_int,format=yuv420p10le,setparams=range=pc:colorspace=bt709:color_primaries=bt709:color_trc=iec61966-2-1`,
    ].join(';'),
    '-c:v', 'libaom-av1', '-crf', String(CRF), '-b:v', '0', '-cpu-used', '3', '-row-mt', '1',
    '-color_range', 'pc', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1',
    '-loop', '0', '-f', 'avif', out,
  ], { stdio: 'inherit' });
  console.log(`${path.relative(ROOT, out)}: ${(fs.statSync(out).size / 1e6).toFixed(2)} MB`);
}

async function main() {
  if (!DRY) {
    fs.rmSync(FRAMES, { recursive: true, force: true }); // a few hundred MB of PNGs
    fs.mkdirSync(FRAMES, { recursive: true });
  }
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.on('pageerror', e => console.error('page error:', e.message));
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return route.continue(); // the game's webfonts
      if (url.hostname === 'race.test' && SCREEN_IDS) return raceStandIn(route);
      if (url.hostname !== 'game.test') return route.abort(); // no race, no tuning reports
      const file = path.join(ROOT, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
    });
    await page.addInitScript(virtualTime, SEED);
    if (SCREEN_IDS) await page.addInitScript(api => { window.IB_RACE_API = api; }, RACE_API);
    await page.goto(`http://game.test/?date=${SCREEN_IDS ? SCREENS_DATE : DATE}`); // Seasons.now() reads the day from the address
    await page.waitForFunction(() => typeof App !== 'undefined' && App.screen === 'playersScreen', null, { polling: 50 });
    await page.evaluate(() => document.fonts.ready);
    if (STILL) await still(page);
    else if (SCREEN_IDS) await screens(page);
    else if (LESSON_IDS) {
      const takes = await recordLessons(page);
      for (const take of takes) encode(take, path.join(MEDIA, 'lessons', `${take.id}.avif`));
    } else {
      const take = await record(page);
      if (!DRY) encode({ ...take, dir: FRAMES, fade: FADE }, path.join(MEDIA, 'gameplay.avif'));
    }
  } finally {
    await browser.close();
    if (!process.argv.includes('--keep')) fs.rmSync(FRAMES, { recursive: true, force: true });
  }
}

main().catch(e => { console.error(e); process.exit(1); });
