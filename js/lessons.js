'use strict';
// Lessons: each part of the game is introduced on its own, as a player
// reaches it, with a little looping picture drawn by the game's own orb code
// (so it always looks like the real thing). The lesson due on a level gets a
// window of its own before the level's intro card, followed by any that go
// with it (`with`: two closely related things, met together); any other
// waits for the next level. How to Play lists every lesson the player has met.
// Seen lessons are kept in p.tips, under the ids of the one-line tips they
// replace.

// kicker: the ribbon above a lesson's title, saying what kind of thing is new
// (a lesson may have its own).
const LESSON_GROUPS = [
  { id: 'basics', title: 'Casting', kicker: 'Stargazer’s tip' },
  { id: 'sky', title: 'Skies and familiars', kicker: 'New in the sky' },
  { id: 'meter', title: 'The Cosmic Meter', kicker: 'New power' },
  { id: 'powerups', title: 'Powerups', kicker: 'New powerup' },
  { id: 'orbs', title: 'Special orbs', kicker: 'New orb' },
  { id: 'world', title: 'As you go', kicker: 'Newly opened' },
];

const skyHas = (level, test) => !!level?.board?.count(test);

// at(n, level, p): due on the intro of campaign level n (n is 0 in the Star
// Forge). open(p): a home-screen lesson, shown once it has opened. level: the
// campaign level it belongs to, for players who were past it before lessons
// came (they are counted as knowing it). power and gift: powerups given with
// it. with: the id of the lesson it follows on the same level. ok: its
// button, if not 'Lovely ✦'. sky: it is played on a little sky of its own
// (Levels.lessonSky) just before the level it is due on, instead of in a
// window on that level's card. Order matters: the first lesson due is the one
// shown (a `with` lesson comes after its partner, and shows alone only if the
// partner was met before it).
const LESSONS = [
  { id: 'aim', group: 'basics', level: 1, title: 'Cast your first orb', text: 'Drag to aim, then let go to cast. When three or more orbs of a kind touch, they pop!', ok: 'Let’s try it out! ✦', at: n => n === 1 },
  { id: 'combo', group: 'basics', with: 'aim', level: 1, title: 'Combos', text: `Pop or drop something with cast after cast and the combo climbs: ×2, ×3, up to ×${Scoring.COMBO_MAX}, on every point the cast scores. Miss once and it slips a step; miss twice in a row and it’s gone.`, at: n => n >= 1 },
  { id: 'swap', group: 'basics', level: 4, title: 'Change your mind?', text: 'Tap the little orb beside the launcher (or press Space) to swap it with the one you hold.', at: n => n >= 4 },
  { id: 'stars', group: 'basics', with: 'swap', level: 4, title: 'Casts to spare', text: `Clear the sky before your casts run out. Every cast still in hand when you win pays ${Scoring.CAST_LEFT}, so the fewer you need, the more you score. Pass the marks on the score bar for ★★ and ★★★.`, at: n => n >= 4 },

  // Each powerup arrives with a couple to try, on the first level it is open.
  { id: 'bomb', group: 'powerups', power: 'bomb', gift: 2, title: 'A gift from the moon: the Moon Bomb', text: 'Tap it in the bar below to load it, then cast. It bursts every orb around where it lands, tombstones too. A powerup never uses up a cast.' },
  { id: 'comet', group: 'powerups', power: 'comet', gift: 2, title: 'A shooting star: the Comet', text: 'It blazes through every orb in its path. It bounces off one wall, then burns out at the next. Every orb it takes scores as a drop, at ×2 or more.' },
  { id: 'prism', group: 'powerups', power: 'prism', gift: 2, title: 'A rainbow: the Prism Orb', text: 'It matches any colour it touches, even two colours at once.' },
  { id: 'ball', group: 'powerups', power: 'crystal', gift: 2, title: 'A seer’s gift: the Crystal Ball', text: 'For five casts you foresee your orb’s whole path, bounces and all, and the very spot where it lands.' },

  // Special orbs: on the first level that has one.
  { id: 'crystal', group: 'orbs', title: 'Crystal orbs', text: 'An icy shell keeps the orb inside from matching. Land a cast right beside it to crack the shell; some take two.', at: (n, l) => skyHas(l, o => o.crystal) },
  { id: 'locks', group: 'orbs', title: 'Thorn-locked orbs', text: 'Thorns keep an orb from matching. Pop orbs right beside it and the thorns break off (or drop it).', at: (n, l) => skyHas(l, o => o.lock) },
  { id: 'veil', group: 'orbs', title: 'Veiled orbs', text: 'Smoke hides these orbs’ colours. Pop something right beside one to lift its veil.', at: (n, l) => skyHas(l, o => o.veil) },
  { id: 'shift', group: 'orbs', title: 'Shifting orbs', text: 'A shifting orb changes colour after every cast, to the one waiting in its little bubble. Catch it on the right one!', at: (n, l) => skyHas(l, o => o.shift) },
  { id: 'timer', group: 'orbs', title: 'Hourglass orbs', text: 'Stone spreads over an hourglass orb with every cast. Pop or drop it before its count runs out for +3 casts, or it turns to stone.', at: (n, l) => skyHas(l, o => o.timer) },
  { id: 'hex', group: 'orbs', title: 'Hex orbs', text: 'An orb with a watching eye is a hex orb. Land beside it without popping anything and your next orb is cursed: it changes colour, and unless it pops, it lands as a new hex orb.', at: (n, l) => skyHas(l, o => o.hex) },
  { id: 'cauldron', group: 'orbs', kicker: 'New in the sky', title: 'Cauldrons', text: 'Every orb you pop beside a cauldron adds to its brew. Three, and it boils over into a free Prism Orb. Drop it or blast it with brew in it and it tips over: the Prism is yours all the same.', at: (n, l) => skyHas(l, o => o.kind === 'cauldron') },
  { id: 'mirror', group: 'orbs', kicker: 'New in the sky', title: 'Lunar mirrors', text: 'Casts glance off silver mirrors. Use them to reach orbs you can’t hit straight on; the aim guide shows the bounce.', at: (n, l) => skyHas(l, o => o.kind === 'mirror') },
  { id: 'shade', group: 'orbs', kicker: 'New in the sky', title: 'Nightshade', text: 'Nightshade creeps into an orb beside it after every cast. Pop orbs right beside it to make it wither, before it takes over. Walled in, it flowers, and then blooms, seeding itself anywhere in the sky.', at: (n, l) => skyHas(l, o => o.kind === 'shade') },
  { id: 'wander', group: 'orbs', title: 'Wandering orbs', text: 'Orbs with a tiny moon in orbit fly to a new spot after every cast, up to three spaces away. Boxed in, they trade places with an orb. Aim where they will be!', at: (n, l) => skyHas(l, o => o.wander) },
  { id: 'eclipse', group: 'orbs', kicker: 'New in the sky', title: 'Eclipse', text: 'Every few casts the sky goes dark and your aim guide shrinks. Pop or drop the glowing sun orb to bring back the light.', at: (n, l) => l.eclipseEvery > 0 },

  // The skies themselves, on the first level that has each.
  { id: 'rescue', group: 'sky', sky: true, level: 14, title: 'Free the familiars', text: 'Familiars are trapped in the sky. Pop the orbs holding them up and they float free, home at last.', at: (n, l) => l.objective === 'rescue' },
  { id: 'reveal', group: 'sky', title: 'The sky goes on…', text: 'This sky is taller than it looks. Clear the lower orbs and what hides above drifts down.', at: (n, l) => l.layout === 'reveal' },
  { id: 'stones', group: 'sky', title: 'Tombstones', text: 'Tombstones can’t be matched. Pop the orbs holding them up and down they drop.', at: (n, l) => skyHas(l, o => o.kind === 'stone') },
  { id: 'descend', group: 'sky', title: 'The sky descends', text: 'Every few casts the whole sky creeps closer. Don’t let it reach the dotted line!', at: (n, l) => l.descendEvery > 0 },

  // The rest, at least three levels after the last new thing, with a few
  // close pairs together: 1 aim and combos (a base of the game: the badge
  // shows from the second cast), 4 swap and casts to spare, 8 Moon Bomb,
  // 11 skill shots (a lesson sky after level 10, where the more advanced
  // lessons begin) and drop and golden orbs, 14 familiars (a lesson sky),
  // 17 Comet, 21 meter and Lucky Streak, 24 festivals (or the first visit
  // home while one runs: its greeting stands in for this lesson), 27
  // tombstones, 31 Prism, 34 tall skies, 41 crystal orbs, 47
  // Crystal Ball, 51 thorns, 58 descending sky, 61 veils, then a special orb
  // every ten levels. The Star Forge is open all along: its lesson, at home
  // after level 15, shows the way there. The tutorial before level 1 teaches
  // swap, casts to spare, drops, golden orbs and combos early.
  { id: 'meter', group: 'meter', level: OPENS.meter, title: 'The Cosmic Meter', text: 'Every orb you clear fills the glowing arc around the launcher. Fill it up and a powerup loads for free!', at: (n, l, p) => Store.opens(p, 'meter') },
  { id: 'drop', group: 'basics', level: 11, title: 'Let them fall', text: 'Orbs left hanging fall, and a fall is worth more than a pop: 30 points each, 40 when five or more fall together.', at: n => n >= 11 },
  { id: 'golden', group: 'basics', with: 'drop', level: 11, title: 'Golden orbs', text: 'An orb with a gold star is a lucky find: pop or drop it for 3 stardust.', at: n => n >= 11 },
  { id: 'skill', group: 'basics', sky: true, level: 11, title: 'Skill shots', text: `Slip a cast through a gap narrower than an orb, into the space behind: the cast scores double, +${Scoring.SKILL_BONUS}, and your combo holds even if nothing pops.`, at: n => n >= 11 },
  { id: 'streak', group: 'meter', with: 'meter', level: OPENS.meter, title: 'Lucky Streak', text: 'Win levels in a row and the next one starts with the Cosmic Meter charged: a quarter, then half, then nearly full. Lose one and the streak starts again.', at: (n, l, p) => Store.opens(p, 'meter') },

  // On the home screen, as each opens.
  { id: 'festivals', group: 'world', level: OPENS.festivals, open: p => Store.opens(p, 'festivals'), title: 'The Wheel of the Year', text: 'Through the year, festivals come to the sky. Their orbs carry little treasures: collect them to climb the festival track for stardust, powerups and a theme to keep.' },
  // The Star Forge is open from the start; after level 15 this shows the way.
  { id: 'forge', group: 'world', kicker: 'Something to find', level: 15, open: p => (p.unlocked || 1) > 15, title: 'Have you found the Star Forge?', text: 'Scroll down the home screen and tap the Star Forge. Cast a sky of your own and share its cosmic code with a friend, or play the Weekly Sky, the same for everyone.' },
  // A festival's treasures on orbs: in practice before level 1 while one runs,
  // or else on the first level played during a festival. No level: however
  // far along a player is, they haven't met these until they see them.
  { id: 'tokens', group: 'basics', title: 'Festival treasures', text: `While a festival runs, some orbs carry its treasures. Pop or drop them, then win the level to keep them. A big glowing one is a great find, worth ${FESTIVAL_RULES.GREAT_VALUE}. Your first ${FESTIVAL_RULES.BLESS_PER_DAY} wins each day are blessed: their treasures count double.`, at: (n, l, p) => Store.opens(p, 'festivals') && !!Seasons.current() },
];
for (const l of LESSONS) {
  if (!l.power) continue;
  l.level = POWERUPS[l.power].from;
  l.at = (n, level, p) => Store.openPowerups(p).includes(l.power);
}

const Lessons = {
  list: LESSONS,
  groups: LESSON_GROUPS,
  get: id => LESSONS.find(l => l.id === id),

  // Once per player: what they had already passed before lessons came.
  migrate(p) {
    if (p.lessons) return;
    p.tips ??= {};
    for (const l of LESSONS) if (l.level && (p.unlocked || 1) > l.level) p.tips[l.id] = true;
    p.lessons = 1;
    Store.save();
  },

  // The lesson for this level's intro card, if one is due. In the campaign
  // (n > 0) a lesson with a sky of its own was played there first; elsewhere
  // (a Forge or Weekly Sky full of familiars, say) it shows in a window too.
  due(p, n, level) { return LESSONS.find(l => !l.open && !(l.sky && n) && !p.tips[l.id] && l.at(n, level, p)) || null; },

  // A lesson with a sky of its own, due before campaign level n is played.
  skyDue(p, n, level) { return LESSONS.find(l => l.sky && !p.tips[l.id] && l.at(n, level, p)) || null; },

  // Every lesson for this level's intro card, in order: the one due, then any
  // that go with it.
  dueAll(p, n, level) {
    const first = this.due(p, n, level);
    if (!first) return [];
    return [first, ...LESSONS.filter(l => l.with === first.id && !p.tips[l.id] && l.at(n, level, p))];
  },

  // A home-screen lesson that has opened and not been seen.
  dueHome(p) { return LESSONS.find(l => l.open && !p.tips[l.id] && l.open(p)) || null; },

  // Seen now: its gift is given.
  learn(p, l) {
    p.tips[l.id] = true;
    if (l.gift) Store.givePowerup(p, l.power, l.gift); else Store.save();
  },

  known(p) { return LESSONS.filter(l => p.tips[l.id]); },

  kicker: l => l.kicker || LESSON_GROUPS.find(gr => gr.id === l.group).kicker,

  giftText(l) {
    if (!l.gift) return '';
    const pu = POWERUPS[l.power];
    return `🎁 ${l.gift} ${pu.name}${l.gift > 1 ? 's' : ''} to try`;
  },

  // A canvas showing lesson `id` at work, looping while it is on screen.
  demo(id, opts) { return Demos.make(id, opts); },
};

// ---------- The pictures ----------
// A stage is the game's own drawing code (Game.prototype) pointed at a small
// canvas, with a sprite cache of its own (so a level in play is never
// disturbed) and the helpers below. Coordinates are the game's: an orb has
// radius GRID.R. Each scene loops every `len` seconds; draw(s, t) draws it at
// time t in the loop. `still` is the moment shown when motion is reduced.
const STAGE = { W: 260, H: 172, LX: 130, LY: 140 };
// The waiting orb sits left of the launcher and a little lower, as in the game.
const SIDE = [STAGE.LX - 46, STAGE.LY + 12];
const span = (t, a, b) => U.clamp((t - a) / (b - a), 0, 1);
const smooth = k => k * k * (3 - 2 * k);
// The Lucky Streak's flame licking up from its base, as flameLick in
// css/style.css: its scale and skew at k (0 to 1) of one lick.
const LICK = [[0, 1, 1, 0], [1 / 3, 0.94, 1.14, -4], [2 / 3, 1.03, 0.95, 3], [1, 1, 1, 0]];
const lick = k => {
  const i = k < 1 / 3 ? 0 : k < 2 / 3 ? 1 : 2, [a0, x0, y0, w0] = LICK[i], [a1, x1, y1, w1] = LICK[i + 1], e = smooth((k - a0) / (a1 - a0));
  return { sx: U.lerp(x0, x1, e), sy: U.lerp(y0, y1, e), skew: (U.lerp(w0, w1, e) * Math.PI) / 180, ox: 12, oy: 21.5 };
};
const grow = k => (k <= 0 ? 0 : U.easeOutBack(Math.min(1, k)));
const hx = (c, r) => [30 + c * GRID.D + (r & 1 ? GRID.R : 0), 24 + r * GRID.RH];
const orb = (color, more) => ({ kind: 'n', color, ph: color * 1.7 + 0.4, ...more });
const TWINKLES = (() => { const r = U.rng(U.hash('lesson-stars')); return Array.from({ length: 16 }, () => [r() * STAGE.W, r() * STAGE.H, r() * 6]); })();

const KIT = {
  backdrop() {
    const g = this.ctx, sky = this.theme.sky;
    const bg = g.createLinearGradient(0, 0, 0, STAGE.H);
    bg.addColorStop(0, sky[0]);
    bg.addColorStop(1, sky[1] || sky[0]);
    g.fillStyle = bg;
    g.fillRect(0, 0, STAGE.W, STAGE.H);
    g.fillStyle = '#ffffff';
    for (const [x, y, ph] of TWINKLES) { g.globalAlpha = 0.2 + 0.2 * Math.sin(this.t * 1.5 + ph); g.fillRect(x, y, 1.4, 1.4); }
    g.globalAlpha = 1;
  },

  put(o, x, y, sc = 1, a = 1) { if (a > 0.01 && sc > 0.01) this.drawOrb(o, x, y, sc, Math.min(1, a)); },

  // Orbs in the sky, each [orb, col, row, popsAt, backAt]: one that pops
  // bursts at popsAt and grows back at backAt, ready for the next loop.
  grid(items, t, dy = 0) {
    for (const [o, c, r, pop = Infinity, back = Infinity] of items) {
      const [x, y] = hx(c, r);
      if (t >= back) this.put(o, x, y + dy, grow(span(t, back, back + 0.4)), span(t, back, back + 0.2));
      else if (t >= pop) this.burst(x, y + dy, (t - pop) / 0.45, this.orbColor(o));
      else this.put(o, x, y + dy);
    }
  },

  burst(x, y, k, color = '#ffffff') {
    if (k <= 0 || k >= 1) return;
    const g = this.ctx, R = GRID.R, e = U.easeOutCubic(k);
    g.save();
    g.globalCompositeOperation = 'lighter';
    const flash = Math.max(0, 1 - k * 2.5);
    if (flash > 0) {
      g.globalAlpha = flash * flash * 0.7;
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(x, y, R * (0.8 + 0.5 * k), 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1 - k;
    g.fillStyle = color;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + x * 0.05, d = R * (0.6 + 1.3 * e);
      this.sparkle(x + Math.cos(a) * d, y + Math.sin(a) * d, 4 * (1 - k) + 1);
    }
    g.restore();
  },

  ring(x, y, k, color, r0, r1, w = 3) {
    if (k <= 0 || k >= 1) return;
    const g = this.ctx;
    g.save();
    g.globalAlpha = 1 - k;
    g.strokeStyle = color;
    g.lineWidth = w * (1 - k) + 0.5;
    g.beginPath(); g.arc(x, y, r0 + (r1 - r0) * U.easeOutCubic(k), 0, Math.PI * 2); g.stroke();
    g.restore();
  },

  // Words that pop in, drift up and fade, like the game's (k: 0 to 1).
  text(str, x, y, k, color = '#ffffff', size = 15) {
    if (k <= 0 || k >= 1) return;
    const g = this.ctx, pop = k < 0.16 ? U.easeOutBack(k / 0.16) : 1;
    g.save();
    g.globalAlpha = Math.min(1, (1 - k) * 2.5);
    g.font = `800 ${size}px Nunito, system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.translate(x, y - k * 20);
    g.scale(pop, pop);
    g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = 'rgba(20,0,40,0.7)';
    g.fillStyle = color;
    Icons.text(g, str, 0, 0, size, { colors: Icons.colors(this.theme.ui), stroke: true });
    g.restore();
  },

  // The launcher's astrolabe ring, with the Cosmic Meter if `meter` is given.
  launcher(meter = null) {
    const g = this.ctx, x = STAGE.LX, y = STAGE.LY, R = GRID.R;
    g.save();
    g.translate(x, y);
    g.strokeStyle = this.theme.ui.accent;
    g.globalAlpha = 0.5;
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(0, 0, R * 1.5, 0, Math.PI * 2); g.stroke();
    g.rotate(this.t * 0.4);
    for (let i = 0; i < 12; i++) {
      g.rotate(Math.PI / 6);
      g.beginPath(); g.moveTo(R * 1.35, 0); g.lineTo(R * (i % 3 === 0 ? 1.75 : 1.6), 0); g.stroke();
    }
    g.restore();
    if (meter == null) return;
    g.save();
    if (meter >= 0.75) {
      const k = 0.5 + 0.5 * Math.sin(this.t * 7);
      g.globalAlpha = 0.45 + 0.45 * k;
      g.strokeStyle = '#9ff3ff'; g.lineWidth = 3;
      g.beginPath(); g.arc(x, y, R * (2.45 + 0.12 * k), 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
    }
    g.lineCap = 'round'; g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.beginPath(); g.arc(x, y, R * 2.1, Math.PI * 0.8, Math.PI * 2.2); g.stroke();
    if (meter > 0.005) {
      const fill = g.createLinearGradient(x - R * 2.1, y, x + R * 2.1, y);
      fill.addColorStop(0, '#7ef0ff'); fill.addColorStop(1, '#ff8ce6');
      g.strokeStyle = fill;
      g.beginPath(); g.arc(x, y, R * 2.1, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * Math.min(1, meter))); g.stroke();
    }
    g.restore();
  },

  // The orb in the launcher, and the next one waiting beside it.
  hold(o, sc = 1, a = 1) { if (o) this.put(o, STAGE.LX, STAGE.LY, sc, a); },
  next(o, sc = 1, a = 1) { if (o) this.put(o, ...SIDE, 0.62 * sc, a); },

  // A dotted aim guide along the points, marching outward.
  aim(pts, a = 1) {
    if (a <= 0.01) return;
    const g = this.ctx, step = 11;
    g.save();
    g.globalAlpha = 0.75 * a;
    g.fillStyle = '#ffffff';
    let d = 24 + ((this.t * 26) % step);
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], len = Math.hypot(x1 - x0, y1 - y0);
      for (; d < len; d += step) { const k = d / len; g.beginPath(); g.arc(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, 2, 0, Math.PI * 2); g.fill(); }
      d -= len;
    }
    g.restore();
  },

  // [x, y, heading] a fraction k of the way along the points.
  along(pts, k) {
    const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
    let d = U.clamp(k, 0, 1) * lens.reduce((a, b) => a + b, 0);
    for (let i = 0; i < lens.length; i++) {
      if (d <= lens[i] || i === lens.length - 1) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], f = lens[i] ? Math.min(1, d / lens[i]) : 1;
        return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, Math.atan2(y1 - y0, x1 - x0)];
      }
      d -= lens[i];
    }
    return [...pts[0], 0];
  },

  // An orb cast from the launcher along the points between times a and b.
  cast(o, pts, t, a, b) {
    if (t < a || t >= b) return;
    const [x, y] = this.along(pts, (t - a) / (b - a));
    this.put(o, x, y);
  },

  // An orb let go at time 0 falls, bounces once off the floor and fades.
  // Returns where it bounced and how long ago (since < 0: not yet).
  fall(o, x, y, t, vx = 0) {
    const floor = STAGE.H - GRID.R - 2, G = 900, t1 = Math.sqrt((2 * Math.max(0, floor - y)) / G);
    if (t < 0) { this.put(o, x, y); return { x, since: -1 }; }
    if (t < t1) { this.put(o, x + vx * t, y + 0.5 * G * t * t); return { x, since: -1 }; }
    const u = t - t1, v = G * t1 * 0.3;
    this.put(o, x + vx * t, Math.min(floor, floor - (v * u - 0.5 * G * u * u)), 1, 1 - span(u, 0.3, 0.65));
    return { x: x + vx * t1, y: floor, since: u };
  },

  shards(x, y, k, color = '#dff6ff', n = 7, size = 5) {
    if (k <= 0 || k >= 1) return;
    const g = this.ctx, e = U.easeOutCubic(k);
    g.save();
    g.fillStyle = color;
    g.globalAlpha = 1 - k;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4, d = GRID.R * (0.6 + 1.5 * e), sz = size * (1 - k * 0.4);
      g.save();
      g.translate(x + Math.cos(a) * d, y + Math.sin(a) * d + 26 * k * k);
      g.rotate(a + k * 6);
      g.beginPath(); g.moveTo(0, -sz); g.lineTo(sz * 0.7, sz * 0.6); g.lineTo(-sz * 0.7, sz * 0.6); g.closePath(); g.fill();
      g.restore();
    }
    g.restore();
  },

  // Sparkles streaming from one point to another (k: 0 to 1).
  stream(x0, y0, x1, y1, k, color, n = 4) {
    const g = this.ctx;
    g.save();
    g.fillStyle = color;
    for (let i = 0; i < n; i++) {
      const q = span(k, i * 0.08, 0.7 + i * 0.08);
      if (q <= 0 || q >= 1) continue;
      const e = U.easeOutCubic(q);
      g.globalAlpha = 1 - q * 0.4;
      this.sparkle(U.lerp(x0, x1, e) + Math.sin(e * Math.PI) * (i - 1.5) * 14, U.lerp(y0, y1, e) - Math.sin(e * Math.PI) * 24, 5);
    }
    g.restore();
  },

  // A tap: a ring opening where a finger touched.
  tap(x, y, k) { this.ring(x, y, k, '#ffffff', 6, 24, 2.5); },

  // The engraved pointer (js/icons.js, as in the game's how-to-cast) with its
  // tip at (x, y), pressing down as `down` goes to 1.
  hand(x, y, down = 0, a = 1) {
    if (a <= 0.01) return;
    const g = this.ctx, ui = this.theme.ui, S = 30 / 24, lift = (1 - down) * 6;
    const paths = this.handPaths ??= { body: new Path2D(Icons.HAND.body), lines: new Path2D(Icons.HAND.lines) };
    g.save();
    if (down > 0.01) { g.globalAlpha = a * down * 0.5; g.fillStyle = ui.foil; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); }
    g.globalAlpha = a;
    g.translate(x + lift * 0.5, y + lift);
    g.scale(S * (1 + (1 - down) * 0.06), S * (1 + (1 - down) * 0.06));
    g.translate(-Icons.HAND.tip[0], -Icons.HAND.tip[1]);
    g.lineJoin = 'round';
    g.fillStyle = ui.card2; g.strokeStyle = ui.foil; g.lineWidth = 1.5;
    g.fill(paths.body); g.stroke(paths.body);
    g.lineWidth = 1; g.stroke(paths.lines);
    g.restore();
  },

  // A caption in a dark pill, so it reads over anything.
  pill(str, x, y, a = 1) {
    if (a <= 0.01) return;
    const g = this.ctx, ui = this.theme.ui;
    g.save();
    g.globalAlpha = a;
    g.font = '800 10px Nunito, system-ui, sans-serif';
    const w = g.measureText(str).width + 18;
    rrect(g, x - w / 2, y - 9, w, 18, 9);
    g.fillStyle = 'rgba(12,6,28,0.88)'; g.fill();
    g.strokeStyle = ui.foil; g.lineWidth = 1.2; g.stroke();
    g.fillStyle = ui.text; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(str, x, y + 0.5);
    g.restore();
  },

  // An orb squeezed as it slips through a gap: wider one way, narrower the other.
  squish(o, x, y, sx, sy) {
    const g = this.ctx;
    g.save(); g.translate(x, y); g.scale(sx, sy); this.put(o, 0, 0); g.restore();
  },

  // The Lucky Streak's flame (the streak icon), as on the home screen: lit,
  // its three layers lick up from the base, each at its own speed (i: which
  // flame of the three, so they don't lick in step), and a full streak sheds
  // embers. The times are the home card's (.flames in css/style.css).
  flame(x, y, sc, lit, i = 0, full = false) {
    const t = this.t, d = -0.5 * i;
    const loop = (delay, dur) => ((((t - delay) / dur) % 1) + 1) % 1;
    Icons.paint(this.ctx, 'streak', x, y, 28 * sc, {
      colors: Icons.colors(this.theme.ui, !lit), fx: lit && full,
      move: !lit ? null : s => {
        if (s.fx) {
          const k = loop(d + (s.vars.e || 0), s.vars.u || 1.3), e = 1 - (1 - k) ** 2, size = 1 - 0.65 * e;
          return { ox: s.at[0], oy: s.at[1], dx: (s.vars.dx || 0) * e, dy: -7 * e, sx: size, sy: size, alpha: k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85 };
        }
        const hot = s.cls.includes('hot'), mid = s.cls.includes('mid');
        return lick(loop(hot ? d - 0.5 : mid ? d - 0.3 : d, hot ? 0.8 : mid ? 1.1 : 1.6));
      },
    });
  },

  label(str, x, y, color, size = 13, a = 1) {
    if (a <= 0.01) return;
    const g = this.ctx;
    g.save();
    g.globalAlpha = a;
    g.font = `800 ${size}px Nunito, system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = 'rgba(20,0,40,0.6)';
    g.fillStyle = color;
    Icons.text(g, str, x, y, size, { colors: Icons.colors(this.theme.ui), stroke: true });
    g.restore();
  },
};

const L0 = [STAGE.LX, STAGE.LY];
const up = (c, r) => [L0, hx(c, r)];

// Three trios along the top, each [left, right, landing below them].
const TRIOS = [[0, 1, 0], [2, 3, 2], [4, 5, 4]];
const trioSky = (pops, back) => TRIOS.flatMap(([a, b], i) => [[orb(i), a, 0, pops[i], back], [orb(i), b, 0, pops[i], back]]);

// The comet's path: off the right wall once, then burning out at the left.
const COMET_PATH = [L0, [240, 108], [20, 44]];
const COMET_SKY = [[0, 0, 0], [1, 0, 1], [2, 0, 2], [3, 0, 3], [4, 0, 0], [5, 0, 1],
  [0, 1, 2], [1, 1, 0], [2, 1, 3], [3, 1, 1], [4, 1, 2], [2, 2, 1], [3, 2, 2]]
  .map(([c, r, color]) => {
    const [x, y] = hx(c, r);
    let hit = Infinity;
    for (let i = 0; i <= 200; i++) {
      const [px, py] = KIT.along(COMET_PATH, i / 200);
      if (Math.hypot(px - x, py - y) < 30) { hit = i / 200; break; }
    }
    return { o: orb(color), c, r, hit };
  });

// The Moon Bomb's blast: every orb within reach, nearest first.
const BOMB_AT = hx(2, 2);
const BOMB_SKY = [[0, 0, 3], [1, 0, 1], [2, 0, 0], [3, 0, 2], [4, 0, 1], [5, 0, 3],
  [0, 1, 2], [1, 1, 'stone'], [2, 1, 0], [3, 1, 3], [4, 1, 1]]
  .map(([c, r, color]) => {
    const [x, y] = hx(c, r), d = Math.hypot(x - BOMB_AT[0], y - BOMB_AT[1]);
    return { o: color === 'stone' ? { kind: 'stone', color: -1 } : orb(color), c, r, delay: d < 84 ? d / 320 : null };
  });

// The Star Forge's lesson draws a little home screen (scrolled `scroll`
// down) and the Star Forge's own, in the player's theme.
const FORGE_SCROLL = 163, FORGE_TILE_Y = 259 - FORGE_SCROLL; // the tile's middle, once scrolled to
function rrect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
const SERIF = '"IM Fell English SC", Georgia, serif', SANS = 'Nunito, system-ui, sans-serif';
function panel(s, x, y, w, h, edge, fill = s.theme.ui.card) {
  const g = s.ctx;
  rrect(g, x, y, w, h, 6);
  g.fillStyle = fill; g.fill();
  g.strokeStyle = edge; g.lineWidth = 1.2; g.stroke();
}
function bars(s, x, y, widths) {
  const g = s.ctx;
  g.fillStyle = 'rgba(255,255,255,0.16)';
  widths.forEach((w, i) => { rrect(g, x, y + i * 7, w, 3.5, 1.75); g.fill(); });
}
function words(s, str, x, y, size, color, font = SANS, weight = 800) {
  const g = s.ctx;
  g.font = `${weight} ${size}px ${font}`;
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  Icons.text(g, str, x, y, size, { colors: Icons.colors(s.theme.ui) });
}
function forgeHome(s, scroll, lit, pressed) {
  const g = s.ctx, ui = s.theme.ui;
  g.save();
  g.translate(0, -scroll);
  words(s, 'Infinite Bubble', 130, 13, 14, ui.foil, SERIF, 400);
  rrect(g, 12, 25, 236, 42, 6); g.fillStyle = ui.foil; g.fill();
  rrect(g, 15.5, 28.5, 229, 35, 4); g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1.2; g.stroke();
  words(s, 'Play', 130, 41, 17, '#1b1208', SERIF, 400);
  words(s, 'Level 16', 130, 56, 8, '#1b1208');
  panel(s, 12, 74, 236, 36, ui.foil); bars(s, 22, 83, [110, 190, 150]);
  // The Lucky Streak's card, its flames lit, and the Astral Chest beside it.
  panel(s, 12, 116, 114, 32, '#ff8a3d'); bars(s, 20, 124, [50]);
  for (let i = 0; i < 3; i++) s.flame(24 + i * 12, 138, 0.42, true, i);
  Icons.paint(g, 'chest', 191, 131, 36, { colors: Icons.colors(ui) });
  panel(s, 12, 154, 236, 44, '#6fb6ff'); bars(s, 22, 163, [70, 150, 150, 150]);
  // The Grimoire: a little scroll between two lacquer rollers, its seal hanging at the left.
  g.fillStyle = '#f1e6cc'; g.fillRect(18, 206, 224, 20);
  [12, 242].forEach(x => { g.fillStyle = ui.seal; rrect(g, x, 203, 6, 26, 2); g.fill(); g.fillStyle = ui.foil; g.fillRect(x - 1, 202, 8, 2.4); g.fillRect(x - 1, 227.6, 8, 2.4); });
  g.strokeStyle = ui.seal; g.lineWidth = 1; g.beginPath(); g.moveTo(31, 203); g.lineTo(33, 210); g.moveTo(39, 203); g.lineTo(37, 210); g.stroke();
  g.beginPath(); g.arc(35, 216, 7, 0, Math.PI * 2); g.fillStyle = '#b6bdc9'; g.fill(); g.strokeStyle = 'rgba(0,0,0,0.45)'; g.stroke();
  g.fillStyle = 'rgba(59,42,28,0.55)'; g.fillRect(50, 211, 80, 3); g.fillRect(50, 218, 120, 2.4);
  // The Curio Shelf (js/menu.js): two lacquer shelves, a name plate for each
  // thing, and the things standing on them.
  const lacquer = (x, y, w, h) => { g.fillStyle = ui.card2; g.fillRect(x, y, w, h); g.save(); g.globalAlpha = 0.45; g.fillStyle = ui.seal; g.fillRect(x, y, w, h); g.restore(); g.fillStyle = ui.foil; g.fillRect(x, y + 1.6, w, 0.7); };
  const ring = (x, y, r, fill, line = ui.foil, lw = 1) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = lw; g.stroke(); } };
  const fire = (x, y, k) => { g.fillStyle = '#ff8a3d'; g.beginPath(); g.ellipse(x, y - 3 * k, 2.2 * k, 3.6 * k, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#ffc14d'; g.beginPath(); g.ellipse(x, y - 2.4 * k, 1.2 * k, 2.2 * k, 0, 0, Math.PI * 2); g.fill(); };
  const orbs = s.theme.orbs.map(o => o.fill);
  const things = {
    map: (cx, by) => { g.fillStyle = ui.foil; g.fillRect(cx - 1, by - 8, 2, 6); g.fillRect(cx - 6, by - 2, 12, 2); ring(cx, by - 20, 11, s.theme.sky[1], ui.foil, 1.6); ring(cx - 3, by - 17, 2.4, ui.foil, null); ring(cx + 3, by - 23, 2.6, ui.seal || orbs[0], null); },
    forge: (cx, by) => { fire(cx, by - 1, 0.9); ring(cx, by - 15, 8.5, '#0b0820', ui.foil, 1.1); [[-3, -16], [3, -16], [0, -12]].forEach(([dx, dy], i) => ring(cx + dx, by + dy, 2.2, orbs[i], null)); g.strokeStyle = ui.foil; g.strokeRect(cx - 2.2, by - 31, 4.4, 8); },
    fortune: (cx, by) => { g.fillStyle = ui.card; g.fillRect(cx - 8, by - 31, 16, 25); g.strokeStyle = ui.foil; g.lineWidth = 1; g.strokeRect(cx - 8, by - 31, 16, 25); g.beginPath(); g.ellipse(cx, by - 18.5, 4.6, 2.4, 0, 0, Math.PI * 2); g.stroke(); ring(cx, by - 18.5, 1.4, ui.foil, null); g.fillStyle = ui.foil; g.fillRect(cx - 10, by - 6, 20, 2); },
    shop: (cx, by) => { fire(cx, by, 1); g.fillStyle = '#16121c'; g.beginPath(); g.ellipse(cx, by - 13, 11, 8.5, 0, 0, Math.PI); g.fill(); g.fillStyle = ui.seal || '#c0304a'; g.beginPath(); g.ellipse(cx, by - 13, 9.5, 2.2, 0, 0, Math.PI * 2); g.fill(); [[-5, -22], [1, -26], [6, -21]].forEach(([dx, dy]) => ring(cx + dx, by + dy, 1.8, ui.seal || '#c0304a', null)); },
    themes: (cx, by) => { ring(cx, by - 20, 10, null, ui.foil, 0.8); [[-0.4, orbs[2]], [0.4, orbs[3]], [0, orbs[0]]].forEach(([a, c]) => { g.save(); g.translate(cx, by - 4); g.rotate(a); g.fillStyle = ui.card; g.fillRect(-5.5, -22, 11, 17); g.strokeStyle = ui.foil; g.lineWidth = 0.8; g.strokeRect(-5.5, -22, 11, 17); ring(0, -15, 2.4, c, null); g.restore(); }); },
    settings: (cx, by) => Icons.paint(g, 'gear', cx, by - 9, 16, { colors: Icons.colors(ui) }),
  };
  [[['Star Map', 'map'], ['Star Forge', 'forge'], ['Fortune', 'fortune']], [['Apothecary', 'shop'], ['Themes', 'themes'], ['Settings', 'settings']]].forEach((row, r) => {
    const y = 234 + r * 56, by = y + 37;
    lacquer(12, by, 236, 11);
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(12, by + 11, 236, 1.6);
    row.forEach(([name, k], c) => {
      const cx = 12 + c * 81 + 37, forge = k === 'forge';
      g.save();
      if (forge && pressed > 0) { g.translate(cx, y + 25); g.scale(1 - 0.06 * pressed, 1 - 0.06 * pressed); g.translate(-cx, -y - 25); }
      if (forge && lit) {
        const glow = 0.5 + 0.5 * Math.sin(s.t * 5);
        g.save(); g.globalAlpha = 0.25 + 0.25 * glow; ring(cx, by - 16, 17, ui.foil, null); g.restore();
      }
      things[k](cx, by);
      g.fillStyle = 'rgba(0,0,0,0.85)'; g.fillRect(cx - 27, by + 2.5, 54, 8);
      g.fillStyle = ui.foil; g.fillRect(cx - 27, by + 2.5, 54, 0.5); g.fillRect(cx - 27, by + 10, 54, 0.5);
      words(s, name, cx, by + 6.6, 7, ui.foil, SERIF, 400);
      g.restore();
    });
  });
  g.restore();
}
// The Star Forge as the alchemist's bench (js/ui.js renderForge): potions
// on a shelf, the racks of vials, the code on parchment by a die, the sky in
// a round flask over its burner, and Cast the sky.
function forgeScreen(s, pressed) {
  const g = s.ctx, ui = s.theme.ui;
  g.fillStyle = ui.bg; g.fillRect(0, 0, STAGE.W, STAGE.H);
  panel(s, 6, 3, 248, 19, 'rgba(255,255,255,0.08)', ui.panel);
  rrect(g, 11, 6, 38, 13, 4); g.strokeStyle = ui.foil; g.lineWidth = 1; g.stroke();
  words(s, '← Home', 30, 12.5, 7, ui.foil);
  words(s, 'Star Forge', 130, 13, 12, ui.foil, SERIF, 400);
  // The shelf: four bottles, the chosen (Mystic) one lit; a plank under each pair.
  const liquids = [ui.muted, ui.foil, ui.seal || '#c0304a', '#2a1630'];
  ['Gentle', 'Mystic', 'Wicked', 'Nightmare'].forEach((name, i) => {
    const x = 14 + (i % 2) * 122, y = 26 + Math.floor(i / 2) * 22;
    g.beginPath(); g.arc(x + 6, y + 12, 5.5, 0, Math.PI * 2); g.fillStyle = liquids[i]; g.globalAlpha = i === 1 ? 1 : 0.7; g.fill(); g.globalAlpha = 1;
    g.fillRect(x + 4, y + 1, 4, 5);
    g.strokeStyle = i === 1 ? ui.foil : ui.foil2 || ui.foil; g.lineWidth = 1; g.stroke();
    g.textAlign = 'left';
    g.font = `900 8px ${SANS}`; g.fillStyle = i === 1 ? ui.foil : ui.text; g.fillText(name, x + 16, y + 9);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + 16, y + 13, 70, 2.5);
    if (i % 2) { g.fillStyle = ui.foil2 || ui.foil; g.fillRect(10, y + 19, 240, 2); }
  });
  // The racks: Sky and Goal, the chosen vial filled.
  [['Sky', 0], ['Goal', 1]].forEach(([label, k], r) => {
    const y = 72 + r * 15;
    g.textAlign = 'left'; g.font = `400 8px ${SERIF}`; g.fillStyle = ui.foil; g.fillText(label, 12, y + 6);
    for (let i = 0; i < 3; i++) {
      const x = 40 + i * 70;
      rrect(g, x, y, 64, 11, 5.5);
      g.fillStyle = i === k ? ui.foil : 'rgba(255,255,255,0.1)'; g.fill();
      g.strokeStyle = ui.foil2 || ui.foil; g.lineWidth = 0.8; g.stroke();
    }
  });
  // The code on parchment, and the die.
  g.fillStyle = '#e8dcc0'; g.fillRect(12, 104, 196, 15);
  words(s, 'L U N A 7', 110, 112, 9, '#1b1208', SERIF, 400);
  rrect(g, 218, 103, 17, 17, 4); g.fillStyle = '#e8dcc0'; g.fill();
  g.fillStyle = '#1b1208'; [[222, 107], [231, 116], [226.5, 111.5]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 1.4, 0, Math.PI * 2); g.fill(); });
  // The flask: its round bulb of sky over a little flame, the facts beside it.
  g.beginPath(); g.arc(40, 141, 15, 0, Math.PI * 2); g.fillStyle = '#07051a'; g.fill();
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5 - (r & 1); c++) {
    g.beginPath(); g.arc(31 + c * 4.6 + (r & 1) * 2.3, 135 + r * 4.2, 2, 0, Math.PI * 2);
    g.fillStyle = s.theme.orbs[(c * 3 + r * 5) % 4].fill; g.fill();
  }
  g.beginPath(); g.arc(40, 141, 15, 0, Math.PI * 2); g.strokeStyle = ui.foil; g.lineWidth = 1.2; g.stroke();
  g.fillStyle = ui.foil; g.fillRect(37, 121, 6, 6);
  g.textAlign = 'left';
  g.font = `800 8px ${SANS}`; g.fillStyle = ui.text; g.fillText('Free 5 familiars', 64, 133);
  g.font = `700 7px ${SANS}`; g.fillStyle = ui.muted; g.fillText('18 casts · 4 colours · Still sky', 64, 144);
  g.save();
  g.translate(190, 160); g.scale(1 - 0.05 * pressed, 1 - 0.05 * pressed); g.translate(-190, -160);
  rrect(g, 132, 151, 116, 18, 6); g.fillStyle = ui.foil; g.fill();
  rrect(g, 134, 153, 112, 14, 4); g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1; g.stroke();
  words(s, 'Cast the sky ✦', 190, 160.5, 9, '#1b1208');
  g.restore();
}

const SCENES = {
  aim: { len: 4.2, still: 1.95, draw(s, t) {
    const P = 1.75, B = 3.2, land = hx(3, 1);
    s.grid([[orb(0), 3, 0, P, B], [orb(0), 4, 0, P, B]], t); // just the pair: one more makes three
    const want = Math.atan2(land[1] - STAGE.LY, land[0] - STAGE.LX), ang = U.lerp(-Math.PI / 2 - 0.35, want, smooth(span(t, 0.2, 1.0)));
    const len = Math.hypot(land[0] - STAGE.LX, land[1] - STAGE.LY);
    s.launcher();
    s.aim([L0, [STAGE.LX + Math.cos(ang) * len, STAGE.LY + Math.sin(ang) * len]], span(t, 0, 0.2) * (1 - span(t, 1.05, 1.2)));
    if (t < 1.1) s.hold(orb(0)); else if (t >= B) s.hold(orb(0), grow(span(t, B, B + 0.4)));
    s.cast(orb(0), [L0, land], t, 1.1, 1.45);
    if (t >= 1.45 && t < P) s.put(orb(0), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(0)));
    s.text('+30', land[0], 30, span(t, P, P + 1.1));
  } },

  swap: { len: 3.6, still: 1.0, draw(s, t) {
    s.grid([[orb(0), 1, 0], [orb(2), 2, 0], [orb(1), 3, 0], [orb(2), 4, 0], [orb(3), 2, 1]], t);
    s.launcher();
    const k = smooth(span(t, 0.8, 1.2)) - smooth(span(t, 2.4, 2.8));
    const main = L0, side = SIDE;
    s.put(orb(0), U.lerp(main[0], side[0], k), U.lerp(main[1], side[1], k) - Math.sin(k * Math.PI) * 18, U.lerp(1, 0.62, k));
    s.put(orb(2), U.lerp(side[0], main[0], k), U.lerp(side[1], main[1], k) + Math.sin(k * Math.PI) * 10, U.lerp(0.62, 1, k));
    s.tap(...side, span(t, 0.6, 1.0));
    s.tap(...side, span(t, 2.2, 2.6));
  } },

  drop: { len: 4.6, still: 1.55, draw(s, t) {
    const P = 1.0, B = 3.7;
    s.grid([[orb(3), 0, 0], [orb(1), 2, 0, P, B], [orb(1), 3, 0, P, B], [orb(2), 5, 0]], t);
    const hangers = [[orb(0), 1, 1, -30], [orb(2), 3, 1, 30], [orb(3), 1, 2, -90], [orb(0), 4, 2, 90]];
    hangers.forEach(([o, c, r, vx], i) => {
      const [x, y] = hx(c, r);
      if (t >= B) { s.put(o, x, y, grow(span(t, B, B + 0.4))); return; }
      const f = s.fall(o, x, y, t - P - 0.08 - i * 0.12, vx);
      if (f.since >= 0) s.text('+30', f.x, f.y - 16, f.since / 1.1, s.orbColor(o), 14);
    });
    s.launcher();
    if (t < 0.55) s.hold(orb(1)); else if (t >= B) s.hold(orb(1), grow(span(t, B, B + 0.4)));
    const land = hx(2, 1); // under both of the pair
    s.cast(orb(1), [L0, land], t, 0.55, 0.95);
    if (t >= 0.95 && t < P) s.put(orb(1), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(1)));
    s.text('+30', 130, 30, span(t, P, P + 1.1));
  } },

  golden: { len: 3.8, still: 1.35, draw(s, t) {
    const P = 1.05, B = 3.0, star = hx(2, 0), land = hx(1, 1);
    s.grid([[orb(0), 0, 0], [orb(2), 1, 0, P, B], [orb(2, { kind: 'star' }), 2, 0, P, B], [orb(1), 3, 0], [orb(3), 4, 0], [orb(1), 5, 0], [orb(3), 3, 1]], t);
    s.launcher();
    if (t < 0.5) s.hold(orb(2)); else if (t >= B) s.hold(orb(2), grow(span(t, B, B + 0.4)));
    s.cast(orb(2), [L0, land], t, 0.5, 0.9);
    if (t >= 0.9 && t < P) s.put(orb(2), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(2)));
    s.stream(star[0], star[1], STAGE.W - 20, 10, span(t, P, P + 0.9), '#ffe066', 5);
    s.text('+3 ✨', star[0], star[1] + 14, span(t, P + 0.1, P + 1.3), '#ffe066', 16);
  } },

  rescue: { len: 4.6, still: 1.85, draw(s, t) {
    const P = 0.95, B = 3.8, land = hx(4, 0), [fx, fy] = hx(2, 1);
    s.grid([[orb(0), 0, 0], [orb(1), 1, 0], [orb(2), 2, 0, P, B], [orb(2), 3, 0, P, B], [orb(3), 5, 0]], t);
    const spirit = { kind: 'spirit', ph: 1 };
    if (t >= B) s.put(spirit, fx, fy, grow(span(t, B, B + 0.4)));
    else {
      const u = t - P - 0.1, floor = STAGE.H - GRID.R - 2, t1 = Math.sqrt((2 * (floor - fy)) / 900);
      if (u < t1) s.put(spirit, fx, fy + (u > 0 ? 450 * u * u : 0));
      else {
        const v = u - t1;
        s.put(spirit, fx, floor - v * 70, 1 + v * 0.3, 1 - span(v, 0.6, 1.5));
        s.text('Freed!', fx, floor - 20, span(v, 0, 1.2), '#ffffff', 16);
      }
    }
    s.launcher();
    if (t < 0.4) s.hold(orb(2)); else if (t >= B) s.hold(orb(2), grow(span(t, B, B + 0.4)));
    s.cast(orb(2), [L0, land], t, 0.4, 0.8);
    if (t >= 0.8 && t < P) s.put(orb(2), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(2)));
  } },

  reveal: { len: 5, still: 1.9, draw(s, t) {
    const g = s.ctx, a = Math.min(span(t, 0, 0.3), 1 - span(t, 4.3, 4.7));
    const dy = -GRID.RH + GRID.RH * smooth(span(t, 1.5, 2.3));
    const rows = [[1, 2, 0, 3, 1, 2], [0, 3, 1, 2, 0], [2, 1, 3, 0, 1, 3], [0, 0, 0, 0, 0]];
    rows.forEach((row, r) => row.forEach((color, c) => {
      const [x, y] = hx(c, r), at = 1.0 + c * 0.05;
      if (r === 3 && t >= at) s.burst(x, y + dy, (t - at) / 0.45, s.orbColor(orb(color)));
      else s.put(orb(color), x, y + dy, 1, a);
    }));
    const mist = g.createLinearGradient(0, 0, 0, 46);
    mist.addColorStop(0, s.theme.sky[0]);
    mist.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = mist;
    g.fillRect(0, 0, STAGE.W, 46);
    s.label('✦', 130, 12, s.theme.ui.foil, 14, span(t, 2.0, 2.4) * (1 - span(t, 3.4, 3.9)));
  } },

  stones: { len: 4.4, still: 1.55, draw(s, t) {
    const P = 1.0, B = 3.4, land = hx(2, 0), [sx, sy] = hx(3, 1);
    s.grid([[orb(0), 0, 0], [orb(2), 1, 0], [orb(3), 3, 0, P, B], [orb(3), 4, 0, P, B], [orb(1), 5, 0]], t);
    const stone = { kind: 'stone', color: -1 };
    if (t >= B) s.put(stone, sx, sy, grow(span(t, B, B + 0.4)));
    else {
      const f = s.fall(stone, sx, sy, t - P - 0.1, 40);
      if (f.since >= 0) s.text('+30', f.x, f.y - 16, f.since / 1.1, '#bdb6cf', 14);
    }
    s.launcher();
    if (t < 0.5) s.hold(orb(3)); else if (t >= B) s.hold(orb(3), grow(span(t, B, B + 0.4)));
    s.cast(orb(3), [L0, land], t, 0.5, 0.9);
    if (t >= 0.9 && t < P) s.put(orb(3), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(3)));
  } },

  descend: { len: 5, still: 3.0, draw(s, t) {
    const g = s.ctx, a = Math.min(span(t, 0, 0.3), 1 - span(t, 4.0, 4.5));
    const steps = [0.6, 1.7, 2.8].reduce((sum, at) => sum + smooth(span(t, at, at + 0.35)), 0);
    const shake = [0.6, 1.7, 2.8].some(at => t >= at && t < at + 0.3) ? Math.sin(t * 70) * 1.2 : 0;
    const line = 128;
    g.save();
    g.strokeStyle = s.theme.ui.danger; g.globalAlpha = 0.7; g.lineWidth = 2; g.setLineDash([6, 6]);
    g.beginPath(); g.moveTo(8, line); g.lineTo(STAGE.W - 8, line); g.stroke();
    g.restore();
    [[2, 0, 1, 3, 2, 0], [1, 3, 0, 2, 1], [0, 2, 3, 1, 0, 2]].forEach((row, r) => row.forEach((color, c) => {
      const [x, y] = hx(c, r);
      s.put(orb(color), x + shake, y + steps * 12, 1, a);
    }));
  } },

  meter: { len: 5.4, still: 3.6, draw(s, t) {
    const pops = [0.7, 1.6, 2.5], B = 4.4, full = 3.2;
    s.grid([...trioSky(pops, B), ...TRIOS.map(([, , land], i) => [orb(i), land, 1, pops[i], B])], t);
    const m = t < full ? pops.reduce((sum, at) => sum + smooth(span(t, at + 0.2, at + 0.6)), 0) / 3 : 0;
    pops.forEach((at, i) => { const [x, y] = hx(TRIOS[i][2], 1); s.stream(x, y, STAGE.LX, STAGE.LY - 44, span(t, at, at + 0.7), '#9ff3ff', 3); });
    s.launcher(m);
    if (t < full) s.hold(orb(3), grow(span(t, 0, 0.3)));
    else s.hold({ kind: 'bomb' }, grow(span(t, full, full + 0.4)), 1 - span(t, 4.9, 5.3));
    s.ring(STAGE.LX, STAGE.LY, span(t, full, full + 0.7), '#9ff3ff', 20, 70, 4);
    s.text('Cosmic Charge!', 130, 80, span(t, full, full + 1.4), '#9ff3ff', 17);
  } },

  streak: { len: 5.2, still: 3.3, draw(s, t) {
    const lit = [0.4, 1.4, 2.4], off = t >= 4.6;
    const n = off ? 0 : lit.filter(at => t >= at).length;
    lit.forEach((at, i) => s.flame(100 + i * 30, 30, 1.2 * (t >= at && !off ? 1 + 0.25 * Math.sin(Math.min(1, (t - at) / 0.3) * Math.PI) : 1), t >= at && !off, i, n === 3));
    if (n) s.label(`Lucky Streak ×${n}`, 130, 60, s.theme.ui.foil, 14);
    const m = (0.25 * smooth(span(t, 0.6, 1.0)) + 0.25 * smooth(span(t, 1.6, 2.0)) + 0.49 * smooth(span(t, 2.6, 3.0))) * (1 - smooth(span(t, 4.4, 5.0)));
    s.launcher(m);
    s.hold(orb(1));
  } },

  // A won sky: the casts still in hand fire off for 100 each, and the score
  // bar fills past its two star marks.
  stars: { len: 5.2, still: 2.9, draw(s, t) {
    const g = s.ctx, N = 5, at = i => 0.9 + i * 0.42, fired = Array.from({ length: N }, (_, i) => t >= at(i)).filter(Boolean).length;
    const spots = [[66, 76], [196, 82], [114, 62], [162, 100], [84, 104]];
    const x0 = 46, x1 = 214, y = 24, fill = 0.4 + 0.12 * fired - (t > 4.6 ? 0.12 * N * smooth(span(t, 4.6, 5.1)) : 0);
    g.save();
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fillRect(x0, y - 4, x1 - x0, 8);
    g.fillStyle = s.theme.ui.foil;
    g.fillRect(x0, y - 4, (x1 - x0) * Math.min(1, fill), 8);
    for (const [k, mark] of [[0.75, 2], [1, 3]]) s.label('★'.repeat(mark), x0 + (x1 - x0) * k, y + 14, fill >= k - 0.001 ? '#ffd34d' : 'rgba(255,255,255,0.4)', 11);
    g.restore();
    s.launcher();
    s.hold(orb(2), 1, 1 - span(t, 0.8, 0.9) + span(t, 4.8, 5.1));
    // The casts left, in their badge.
    const bx = STAGE.LX + 64, by = STAGE.LY + 4;
    g.save();
    g.fillStyle = 'rgba(10,4,30,0.6)'; g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 1.5;
    g.beginPath(); g.arc(bx, by, 15, 0, Math.PI * 2); g.fill(); g.stroke();
    g.restore();
    s.label(String(t > 4.8 ? N : N - fired), bx, by + 1, '#ffffff', 15);
    s.label('Casts to spare', 130, 120, s.theme.ui.foil, 13, span(t, 0.5, 0.8) * (1 - span(t, 4.4, 4.8)));
    spots.forEach(([x, yy], i) => {
      const k = span(t, at(i), at(i) + 0.3);
      if (k > 0 && k < 1) s.put(orb(i % 4), U.lerp(STAGE.LX, x, k), U.lerp(STAGE.LY, yy, k), 0.5);
      s.burst(x, yy, span(t, at(i) + 0.3, at(i) + 0.75), '#ffd34d');
      s.text(`+${Scoring.CAST_LEFT}`, x, yy, span(t, at(i) + 0.3, at(i) + 1.4), s.theme.ui.foil, 13);
    });
  } },

  combo: { len: 4.6, still: 1.75, draw(s, t) {
    const casts = [[0.3, 0.6], [1.2, 1.5], [2.1, 2.4]], pops = casts.map(([, b]) => b + 0.05), B = 3.6;
    s.grid(trioSky(pops, B), t);
    s.launcher();
    casts.forEach(([a, b], i) => {
      const land = hx(TRIOS[i][2], 1), o = orb(i);
      s.cast(o, [L0, land], t, a, b);
      if (t >= b && t < pops[i]) s.put(o, ...land);
      if (t >= pops[i] && t < B) s.burst(...land, (t - pops[i]) / 0.45, s.orbColor(o));
      if (t >= (i ? casts[i - 1][1] : 0) && t < a) s.hold(o, i ? grow(span(t, casts[i - 1][1], casts[i - 1][1] + 0.3)) : 1);
      s.text(['+30', '+60', '+90'][i], land[0], land[1] - 30, span(t, pops[i], pops[i] + 1.1), '#ffffff', 14);
      if (i) s.text(`×${i + 1} combo`, 130, 96, span(t, pops[i], pops[i] + 1.0), s.theme.ui.accent, 17);
    });
    if (t >= B) s.hold(orb(0), grow(span(t, B, B + 0.4)));
  } },

  skill: { len: 4.4, still: 1.45, draw(s, t) {
    const P = 1.2, B = 3.2, gapY = 82, land = [130, 24];
    for (const [x, color] of [[15, 0], [55, 3], [95, 2], [165, 3], [205, 2], [245, 0]]) s.put(orb(color), x, gapY);
    for (const [x, color, pops] of [[50, 3, false], [90, 1, true], [170, 1, true], [210, 2, false]]) {
      if (!pops || t < P) s.put(orb(color), x, 24);
      else if (t < B) s.burst(x, 24, (t - P) / 0.45, s.orbColor(orb(color)));
      else s.put(orb(color), x, 24, grow(span(t, B, B + 0.4)));
    }
    s.launcher();
    s.aim([L0, land], span(t, 0, 0.2) * (1 - span(t, 0.45, 0.55)));
    if (t < 0.5) s.hold(orb(1)); else if (t >= B) s.hold(orb(1), grow(span(t, B, B + 0.4)));
    if (t >= 0.5 && t < 1.05) {
      const y = U.lerp(STAGE.LY, land[1], (t - 0.5) / 0.55), bump = Math.max(0, 1 - Math.abs(y - gapY) / 28);
      s.squish(orb(1), 130, y, 1 - 0.24 * bump, 1 + 0.14 * bump);
    }
    if (t >= 1.05 && t < P) s.put(orb(1), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(1)));
    s.text('Skill shot! ×2', 130, 54, span(t, P, P + 1.3), '#9ff3ff', 18);
    s.text('+210', 130, 118, span(t, P + 0.25, P + 1.4), '#9ff3ff', 14);
  } },

  bomb: { len: 4.4, still: 1.0, draw(s, t) {
    const boom = 0.75, B = 3.2, g = s.ctx;
    const shake = t >= boom && t < boom + 0.3 ? Math.sin(t * 80) * 2 : 0;
    g.save();
    g.translate(shake, 0);
    for (const { o, c, r, delay } of BOMB_SKY) {
      const [x, y] = hx(c, r);
      if (delay == null || t < boom + delay) s.put(o, x, y);
      else if (t < B) s.burst(x, y, (t - boom - delay) / 0.45, s.orbColor(o));
      else s.put(o, x, y, grow(span(t, B, B + 0.4)));
    }
    g.restore();
    s.launcher();
    if (t < 0.35) s.hold({ kind: 'bomb' }); else if (t >= B) s.hold({ kind: 'bomb' }, grow(span(t, B + 0.2, B + 0.6)));
    s.aim([L0, BOMB_AT], 1 - span(t, 0.25, 0.35));
    s.cast({ kind: 'bomb' }, [L0, BOMB_AT], t, 0.35, 0.7);
    if (t >= 0.7 && t < boom) s.put({ kind: 'bomb' }, ...BOMB_AT);
    s.burst(...BOMB_AT, span(t, boom, boom + 0.5), s.theme.ui.foil);
    s.ring(...BOMB_AT, span(t, boom, boom + 0.6), s.theme.ui.foil, 12, 95, 5);
  } },

  comet: { len: 4.6, still: 1.75, draw(s, t) {
    const a = 0.5, b = 2.3, B = 3.6, k = span(t, a, b);
    for (const { o, c, r, hit } of COMET_SKY) {
      const [x, y] = hx(c, r), at = a + hit * (b - a);
      if (t < at) s.put(o, x, y);
      else if (t < B) s.burst(x, y, (t - at) / 0.45, s.orbColor(o));
      else s.put(o, x, y, grow(span(t, B, B + 0.4)));
    }
    s.launcher();
    const comet = { kind: 'comet', ang: -Math.PI / 2 + 0.28 };
    if (t < a) s.hold(comet); else if (t >= B) s.hold(comet, grow(span(t, B + 0.2, B + 0.6)));
    s.aim(COMET_PATH, span(t, 0, 0.15) * (1 - span(t, 0.4, 0.5)));
    const g = s.ctx;
    if (t >= a && t < b) {
      g.save();
      for (let i = 1; i <= 6; i++) {
        const [x, y] = s.along(COMET_PATH, k - i * 0.014);
        g.globalAlpha = (1 - i / 7) * 0.8;
        g.fillStyle = i % 2 ? s.theme.ui.foil : '#ff7a3c';
        s.sparkle(x, y + Math.sin(i * 2.1 + t * 9) * 3, 3);
      }
      g.restore();
      const [x, y, ang] = s.along(COMET_PATH, k);
      s.drawComet(x, y, ang, 1.15, 1, 1);
    }
    const bounce = a + (b - a) * (Math.hypot(110, 32) / (Math.hypot(110, 32) + Math.hypot(220, 64)));
    s.ring(250, 108, span(t, bounce, bounce + 0.4), s.theme.ui.foil, 4, 18, 2);
    s.burst(20, 44, span(t, b, b + 0.6), '#ff7a3c');
    s.ring(20, 44, span(t, b, b + 0.6), s.theme.ui.foil, 8, 34, 3);
  } },

  prism: { len: 4.2, still: 1.2, draw(s, t) {
    const P = 1.0, B = 3.0, land = hx(2, 1), prism = { kind: 'prism' };
    s.grid([[orb(3), 0, 0], [orb(1), 1, 0], [orb(0), 2, 0, P, B], [orb(2), 3, 0, P, B], [orb(3), 4, 0], [orb(1), 5, 0],
      [orb(1), 0, 1], [orb(0), 1, 1, P, B], [orb(2), 3, 1, P, B], [orb(3), 4, 1]], t);
    s.launcher();
    if (t < 0.45) s.hold(prism); else if (t >= B) s.hold(prism, grow(span(t, B, B + 0.4)));
    s.cast(prism, [L0, land], t, 0.45, 0.85);
    if (t >= 0.85 && t < P) s.put(prism, ...land);
    if (t >= P) {
      const k = (t - P) / 0.5;
      [0, 1, 2, 3].forEach(i => s.burst(land[0], land[1], k - i * 0.04, s.orbColor(orb(i))));
    }
    s.text('Two colours at once!', 130, 100, span(t, P + 0.1, P + 1.5), s.theme.ui.accent, 15);
  } },

  ball: { len: 6, still: 1.5, draw(s, t) {
    s.grid([[orb(2), 0, 0], [orb(0), 1, 0], [orb(1), 2, 0], [orb(3), 3, 0], [orb(2), 4, 0], [orb(0), 5, 0]], t);
    // The aim sweeps from a straight cast up-left to one off the left wall.
    const a = -Math.PI / 2 - (1.05 + 0.2 * Math.sin((t / 6) * Math.PI * 2));
    const ca = Math.abs(Math.cos(a)), sa = Math.abs(Math.sin(a)), row = hx(0, 1)[1];
    const dw = (STAGE.LX - GRID.R) / ca, yw = STAGE.LY - sa * dw;
    const end = yw > row ? [GRID.R + (yw - row) * (ca / sa), row] : [STAGE.LX - (STAGE.LY - row) * (ca / sa), row];
    const pts = yw > row ? [L0, [GRID.R, yw], end] : [L0, end];
    const spot = [0, 1, 2, 3, 4].map(c => hx(c, 1)).reduce((p, q) => (Math.abs(q[0] - end[0]) < Math.abs(p[0] - end[0]) ? q : p));
    const g = s.ctx;
    // The Crystal Ball's glow round the launcher.
    const pulse = 1 + Math.sin(s.t * 3) * 0.06, glow = g.createRadialGradient(STAGE.LX, STAGE.LY, 10, STAGE.LX, STAGE.LY, 44 * pulse);
    glow.addColorStop(0, 'rgba(181,140,255,0.45)'); glow.addColorStop(1, 'rgba(181,140,255,0)');
    g.fillStyle = glow;
    g.beginPath(); g.arc(STAGE.LX, STAGE.LY, 44 * pulse, 0, Math.PI * 2); g.fill();
    s.launcher();
    s.aim(pts, 1);
    s.put(orb(0), ...spot, 1, 0.4);
    g.save();
    g.strokeStyle = '#ffffff'; g.globalAlpha = 0.6; g.lineWidth = 1.5; g.setLineDash([4, 4]);
    g.beginPath(); g.arc(...spot, GRID.R, 0, Math.PI * 2); g.stroke();
    g.restore();
    s.hold(orb(0));
    s.label('🔮 5', STAGE.LX + 54, STAGE.LY + 6, s.theme.ui.foil, 13);
  } },

  crystal: { len: 5, still: 2.3, draw(s, t) {
    const [cx, cy] = hx(2, 0), B = 4.0, hit1 = 0.75, hit2 = 2.05;
    s.grid([[orb(3), 0, 0], [orb(0), 1, 0], [orb(2), 3, 0], [orb(1), 4, 0], [orb(2), 5, 0]], t);
    const hp = t < hit1 ? 2 : t < hit2 ? 1 : 0;
    const smash = span(t, hit2, hit2 + 0.75);
    if (t >= B) s.put(orb(1, { crystal: 2 }), cx, cy, grow(span(t, B, B + 0.4)));
    else s.put(orb(1, { crystal: hp || undefined }), cx, cy, (t > 3.6 ? 1 - span(t, 3.6, 3.95) : 1) * (1 + 0.12 * Math.sin(Math.PI * Math.min(1, smash * 1.6))));
    if (hp === 0 && t < 3.6) s.label('✦', cx + 14, cy - 14, '#ffffff', 12, Math.sin(span(t, hit2 + 0.3, hit2 + 1.0) * Math.PI));
    s.drawCrystalCrack(cx, cy, span(t, hit1, hit1 + 0.45));
    s.drawCrystalShatter(cx, cy, smash);
    const shots = [[orb(3), hx(1, 1), 0.3, 0.7], [orb(0), hx(2, 1), 1.6, 2.0]];
    s.launcher();
    shots.forEach(([o, land, a, b], i) => {
      s.cast(o, [L0, land], t, a, b);
      if (t >= b) s.put(o, ...land, 1 - span(t, 3.6, 3.95));
      if (t < a && t >= (i ? shots[0][3] : 0)) s.hold(o, grow(span(t, i ? shots[0][3] : 0, (i ? shots[0][3] : 0) + 0.3)));
    });
  } },

  locks: { len: 4.8, still: 1.45, draw(s, t) {
    const P = 1.0, B = 3.6, [lx, ly] = hx(3, 0), land = hx(1, 1);
    s.grid([[orb(3), 0, 0], [orb(2), 1, 0, P, B], [orb(2), 2, 0, P, B], [orb(1), 4, 0], [orb(3), 5, 0], [orb(1), 3, 1]], t);
    const brk = span(t, P + 0.1, P + 0.76);
    if (t < P + 0.1) s.put(orb(0, { lock: true, ph: 0 }), lx, ly);
    else {
      s.put(orb(0), lx, ly, 1 + 0.12 * Math.sin(Math.PI * Math.min(1, brk * 1.6)));
      s.drawThornBreak(lx, ly, brk);
      s.label('✦', lx + 15, ly - 15, '#ffffff', 12, Math.sin(span(t, P + 0.6, P + 1.3) * Math.PI));
      if (t >= B) s.drawSprite('thorns', lx, ly, grow(span(t, B, B + 0.4)), span(t, B, B + 0.3));
    }
    s.launcher();
    if (t < 0.5) s.hold(orb(2)); else if (t >= B) s.hold(orb(2), grow(span(t, B, B + 0.4)));
    s.cast(orb(2), [L0, land], t, 0.5, 0.9);
    if (t >= 0.9 && t < P) s.put(orb(2), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(2)));
  } },

  veil: { len: 4.8, still: 1.4, draw(s, t) {
    const P = 1.0, B = 3.6, [vx, vy] = hx(3, 0), land = hx(1, 1);
    s.grid([[orb(3), 0, 0], [orb(2), 1, 0, P, B], [orb(2), 2, 0, P, B], [orb(0), 4, 0], [orb(3), 5, 0], [orb(0), 3, 1]], t);
    const lift = span(t, P + 0.05, P + 0.85) * (1 - span(t, B, B + 0.5));
    if (lift >= 1) s.put(orb(1), vx, vy);
    else s.drawVeil(orb(1, { veil: !lift }), vx, vy, 1, 1, 0, lift);
    s.label('✦', vx + 15, vy - 15, '#ffffff', 12, Math.sin(span(t, P + 0.5, P + 1.2) * Math.PI));
    s.launcher();
    if (t < 0.5) s.hold(orb(2)); else if (t >= B) s.hold(orb(2), grow(span(t, B, B + 0.4)));
    s.cast(orb(2), [L0, land], t, 0.5, 0.9);
    if (t >= 0.9 && t < P) s.put(orb(2), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(2)));
  } },

  shift: { len: 4.6, still: 1.2, draw(s, t) {
    const ticks = [0.9, 1.8], P = 2.5, B = 3.8, [sx, sy] = hx(2, 0), land = hx(1, 1);
    s.grid([[orb(3), 0, 0], [orb(2), 1, 0, P, B], [orb(1), 3, 0], [orb(0), 4, 0], [orb(1), 5, 0], [orb(1), 0, 1], [orb(3), 2, 1]], t);
    // It moves through CYCLE, the next colour waiting in its bubble; at each
    // tick the bubble swells into it (shiftT is on the stage's clock).
    const CYCLE = [0, 3, 2, 1], step = t >= B || t < ticks[0] ? 0 : t < ticks[1] ? 1 : 2;
    const shifting = { shift: true, next: CYCLE[step + 1], was: step ? CYCLE[step - 1] : undefined, shiftT: step ? s.t - (t - ticks[step - 1]) : undefined };
    if (t >= B) s.put(orb(0, { shift: true, next: CYCLE[1] }), sx, sy, grow(span(t, B, B + 0.4)));
    else if (t < P) s.put(orb(CYCLE[step], shifting), sx, sy);
    else s.burst(sx, sy, (t - P) / 0.45, s.orbColor(orb(2)));
    for (const at of ticks) { s.ring(sx, sy, span(t, at, at + 0.4), '#ffffff', 16, 30, 2); s.ring(STAGE.LX, STAGE.LY, span(t, at - 0.1, at + 0.3), s.theme.ui.accent, 30, 40, 2); }
    s.launcher();
    if (t < 2.0) s.hold(orb(2)); else if (t >= B) s.hold(orb(2), grow(span(t, B, B + 0.4)));
    s.cast(orb(2), [L0, land], t, 2.0, 2.4);
    if (t >= 2.4 && t < P) s.put(orb(2), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(2)));
    s.text('+30', sx, 34, span(t, P, P + 1.1));
  } },

  timer: { len: 5, still: 3.0, draw(s, t) {
    const ticks = [0.9, 1.8], P = 2.7, B = 4.0, [hx0, hy0] = hx(2, 0), land = hx(1, 1);
    s.grid([[orb(0), 0, 0], [orb(3), 1, 0, P, B], [orb(1), 3, 0], [orb(2), 4, 0], [orb(0), 5, 0], [orb(2), 2, 1]], t);
    const left = t < ticks[0] ? 3 : t < ticks[1] ? 2 : 1;
    if (t >= B) s.put(orb(3, { timer: 3 }), hx0, hy0, grow(span(t, B, B + 0.4)));
    // The stone spreads at each tick (tickT is on the stage's clock).
    else if (t < P) s.put(orb(3, { timer: left, tickT: left < 3 ? s.t - (t - ticks[2 - left]) : undefined }), hx0, hy0);
    else s.burst(hx0, hy0, (t - P) / 0.45, '#ffe9a0');
    for (const at of ticks) s.ring(hx0, hy0, span(t, at, at + 0.4), '#ffe9a0', 16, 30, 2);
    s.launcher();
    if (t < 2.2) s.hold(orb(3)); else if (t >= B) s.hold(orb(3), grow(span(t, B, B + 0.4)));
    s.cast(orb(3), [L0, land], t, 2.2, 2.6);
    if (t >= 2.6 && t < P) s.put(orb(3), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(3)));
    s.text('+3 casts', hx0, 40, span(t, P, P + 1.3), '#ffe9a0', 17);
  } },

  hex: { len: 7.6, still: 4.4, draw(s, t) {
    // A cast lands beside the hex orb without a pop: the next orb is cursed.
    // Cast, it keeps its eye, and where it lands it stays, a new hex orb.
    const land = hx(2, 1), [ex, ey] = hx(2, 0), land2 = hx(4, 1), C = 3.1, B = 6.6, side = SIDE;
    s.grid([[orb(0), 0, 0], [orb(2), 1, 0], [orb(1, { hex: true }), 2, 0], [orb(3), 3, 0], [orb(0), 4, 0], [orb(2), 5, 0]], t);
    s.ring(ex, ey, span(t, 1.0, 1.6), '#d38cff', 16, 36, 3);
    s.launcher();
    const gone = 1 - span(t, B - 0.3, B), out = 1 - span(t, B + 0.2, B + 0.6);
    s.cast(orb(0), [L0, land], t, 0.5, 0.9);
    if (t >= 0.9) s.put(orb(0), ...land, gone);
    s.cast(orb(3, { cursed: true }), [L0, land2], t, C, C + 0.4);
    if (t >= C + 0.4) s.put(orb(3, { hex: true }), ...land2, gone);
    const toLauncher = (o, k) => s.put(o, U.lerp(side[0], STAGE.LX, k), U.lerp(side[1], STAGE.LY, k), U.lerp(0.62, 1, k));
    if (t < 0.5) s.hold(orb(0), grow(span(t, 0, 0.3)));
    if (t < 1.2) s.next(orb(2), grow(span(t, 0, 0.3)));
    else if (t < 1.7) toLauncher(orb(2), smooth(span(t, 1.2, 1.5)));
    else if (t < C) s.hold(orb(3, { cursed: true }));
    if (t >= 1.5 && t < C + 0.1) s.next(orb(1), grow(span(t, 1.5, 1.8)));
    else if (t >= C + 0.1 && t < C + 0.5) toLauncher(orb(1), smooth(span(t, C + 0.1, C + 0.4)));
    else if (t >= C + 0.5) s.hold(orb(1), 1, out);
    s.burst(STAGE.LX, STAGE.LY, span(t, 1.7, 2.2), '#d38cff');
    s.text('Cursed!', STAGE.LX, STAGE.LY - 42, span(t, 1.75, 2.95), '#d38cff', 16);
    s.burst(...land2, span(t, C + 0.4, C + 0.9), '#d38cff');
    s.text('A new hex orb!', Math.min(land2[0], STAGE.W - 74), land2[1] + 36, span(t, C + 0.5, C + 2.3), '#d38cff', 15);
  } },

  cauldron: { len: 6, still: 3.5, draw(s, t) {
    // Two casts: the first pops two orbs beside it, the second one more (and
    // one that isn't beside it, which adds nothing). Three fill it.
    const [kx, ky] = hx(2, 1), boil = 3.3, B = 4.8;
    const pops = [[2, 0, 0, 1.2, 1], [3, 0, 0, 1.2, 1], [1, 1, 1, 2.6, 1], [1, 2, 1, 2.6, 0]];
    const feeds = pops.filter(p => p[4]);
    s.grid([[orb(1), 0, 0], [orb(3), 1, 0], [orb(2), 4, 0], [orb(0), 5, 0], [orb(3), 3, 1],
      ...pops.map(([c, r, color, at]) => [orb(color), c, r, at, B])], t);
    feeds.forEach(([c, r, , at]) => { const [x, y] = hx(c, r); s.stream(x, y, kx, ky - 6, span(t, at, at + 0.6), '#7dffb0', 3); });
    const charge = t >= boil ? 0 : feeds.filter(([, , , at]) => t >= at + 0.35).length;
    s.put({ kind: 'cauldron', charge, ph: 0 }, kx, ky);
    s.burst(kx, ky, span(t, boil, boil + 0.6), '#7dffb0');
    s.ring(kx, ky, span(t, boil, boil + 0.6), '#7dffb0', 16, 48, 4);
    s.text('Free Prism!', kx, ky - 34, span(t, boil + 0.1, boil + 1.4), '#7dffb0', 16);
    s.launcher();
    const fly = span(t, boil + 0.1, boil + 0.8);
    if (fly > 0 && fly < 1) s.put({ kind: 'prism' }, U.lerp(kx, STAGE.LX, fly), U.lerp(ky, STAGE.LY, fly) - Math.sin(fly * Math.PI) * 50, 0.8 + 0.2 * fly);
    if (t < boil + 0.8) s.hold(orb(3), Math.min(grow(span(t, 0, 0.3)), 1 - span(t, boil + 0.6, boil + 0.8)));
    else s.hold({ kind: 'prism' }, 1, 1 - span(t, 5.4, 5.8));
  } },

  mirror: { len: 4.4, still: 1.45, draw(s, t) {
    const path = [L0, [148, 92], hx(1, 0)], P = 1.3, B = 3.4, a = 0.5, b = 1.2;
    const hit = a + (b - a) * (Math.hypot(18, 48) / (Math.hypot(18, 48) + Math.hypot(78, 68)));
    s.grid([[orb(0), 0, 0, P, B], [orb(1), 2, 0], [orb(2), 3, 0], [orb(3), 4, 0], [orb(1), 5, 0], [orb(0), 0, 1, P, B], [orb(3), 4, 1]], t);
    s.put({ kind: 'mirror', ph: 0, flash: t >= hit ? 1 - span(t, hit, hit + 0.5) : 0 }, ...hx(3, 1));
    s.launcher();
    s.aim(path, span(t, 0, 0.15) * (1 - span(t, 0.4, 0.5)));
    if (t < a) s.hold(orb(0)); else if (t >= B) s.hold(orb(0), grow(span(t, B, B + 0.4)));
    s.cast(orb(0), path, t, a, b);
    if (t >= b && t < P) s.put(orb(0), ...path[2]);
    if (t >= P) s.burst(...path[2], (t - P) / 0.45, s.orbColor(orb(0)));
    s.text('+30', 50, 40, span(t, P, P + 1.1));
  } },

  shade: { len: 5.4, still: 1.3, draw(s, t) {
    const spread = 1.0, P = 2.45, B = 4.4, [nx, ny] = hx(2, 1), [qx, qy] = hx(3, 1), land = hx(2, 2);
    s.grid([[orb(0), 0, 0], [orb(3), 1, 0], [orb(1), 2, 0], [orb(3), 3, 0], [orb(1), 4, 0], [orb(2), 5, 0],
      [orb(1), 0, 1], [orb(2), 1, 1, P, B], [orb(3), 4, 1], [orb(2), 1, 2, P, B]], t);
    // It creeps into the orb beside it, then withers when orbs pop beside it.
    if (t < spread + 0.2 || t >= B) s.put(orb(0), qx, qy, t >= B ? grow(span(t, B, B + 0.4)) : 1);
    else s.put({ kind: 'shade', ph: 1 }, qx, qy, grow(span(t, spread + 0.2, spread + 0.5)), 1 - span(t, B - 0.4, B));
    s.burst(qx, qy, span(t, spread, spread + 0.5), '#c58cff');
    s.text('Nightshade spreads!', qx + 20, qy + 44, span(t, spread, spread + 1.2), '#c58cff', 13);
    const wither = span(t, P + 0.1, P + 0.8);
    if (t >= B) s.put({ kind: 'shade', ph: 0 }, nx, ny, grow(span(t, B, B + 0.4)));
    else s.put({ kind: 'shade', ph: 0 }, nx, ny, 1 - 0.6 * wither, 1 - wither);
    s.shards(nx, ny, wither, '#9a5cff', 6, 4);
    s.launcher();
    if (t < 2.0) s.hold(orb(2)); else if (t >= B) s.hold(orb(2), grow(span(t, B, B + 0.4)));
    s.cast(orb(2), [L0, land], t, 2.0, 2.35);
    if (t >= 2.35 && t < P) s.put(orb(2), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(2)));
  } },

  wander: { len: 4.8, still: 1.25, draw(s, t) {
    // It hops among spots in the sky, each attached and within three cells:
    // under the top row, along it, then up into the gap in it, and back.
    s.grid([[orb(0), 0, 0], [orb(2), 1, 0], [orb(3), 2, 0], [orb(0), 3, 0], [orb(2), 5, 0], [orb(3), 0, 1], [orb(0), 4, 1]], t);
    const spots = [hx(1, 1), hx(3, 1), hx(4, 0)], hops = [1.0, 2.4, 3.8];
    let at = spots[0];
    hops.forEach((h, i) => {
      const k = smooth(span(t, h, h + 0.5));
      if (k <= 0) return;
      const from = spots[i], to = spots[(i + 1) % 3];
      at = [U.lerp(from[0], to[0], k), U.lerp(from[1], to[1], k) - Math.sin(k * Math.PI) * 26];
    });
    s.put(orb(1, { wander: true }), ...at);
    s.launcher();
    for (const h of hops) s.ring(STAGE.LX, STAGE.LY, span(t, h - 0.25, h + 0.2), s.theme.ui.accent, 30, 42, 2);
    s.hold(orb(3));
  } },

  eclipse: { len: 5.6, still: 1.5, draw(s, t) {
    const P = 2.5, B = 4.4, [ux, uy] = hx(2, 0), land = hx(2, 1), g = s.ctx;
    const dark = span(t, 0.4, 1.0) * (1 - span(t, P + 0.1, P + 0.8));
    s.grid([[orb(2), 0, 0], [orb(1), 1, 0], [orb(0), 3, 0, P, B], [orb(3), 4, 0], [orb(1), 5, 0], [orb(3), 0, 1], [orb(2), 1, 1], [orb(1), 3, 1]], t);
    s.launcher();
    if (t < 2.0) s.hold(orb(0)); else if (t >= B) s.hold(orb(0), grow(span(t, B, B + 0.4)));
    if (dark > 0) { g.fillStyle = `rgba(5,0,15,${0.62 * dark})`; g.fillRect(0, 0, STAGE.W, STAGE.H); }
    if (t < P) {
      if (dark > 0) {
        const pulse = 1 + Math.sin(s.t * 5) * 0.12, rg = g.createRadialGradient(ux, uy, GRID.R * 0.6, ux, uy, GRID.R * 2.6 * pulse);
        rg.addColorStop(0, `rgba(255,211,77,${0.7 * dark})`); rg.addColorStop(1, 'rgba(255,140,40,0)');
        g.fillStyle = rg;
        g.beginPath(); g.arc(ux, uy, GRID.R * 2.6 * pulse, 0, Math.PI * 2); g.fill();
      }
      s.put(orb(0), ux, uy, 1.05);
      g.save();
      g.globalAlpha = dark;
      g.translate(ux, uy); g.rotate(s.t);
      g.strokeStyle = '#ffd34d'; g.lineWidth = 2;
      for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(GRID.R * 1.1, 0); g.lineTo(GRID.R * 1.45, 0); g.stroke(); }
      g.restore();
    } else if (t < B) s.burst(ux, uy, (t - P) / 0.45, '#ffd34d');
    else s.put(orb(0), ux, uy, grow(span(t, B, B + 0.4)));
    s.aim([L0, [STAGE.LX, STAGE.LY - 40]], span(t, 1.3, 1.5) * (1 - span(t, 1.9, 2.0)));
    s.cast(orb(0), [L0, land], t, 2.0, 2.4);
    if (t >= 2.4 && t < P) s.put(orb(0), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(0)));
    s.text('The light returns', 130, 96, span(t, P + 0.2, P + 1.6), '#ffd34d', 15);
  } },

  festivals: { len: 4.8, still: 1.5, draw(s, t) {
    const P = 1.0, B = 3.6, land = hx(2, 1), [tx, ty] = hx(2, 0);
    s.grid([[orb(0), 0, 0], [orb(1), 1, 0], [orb(2, { token: 1 }), 2, 0, P, B], [orb(2), 3, 0, P, B], [orb(3, { token: 1 }), 4, 0],
      [orb(3), 0, 1], [orb(1), 1, 1], [orb(0), 3, 1]], t);
    s.launcher();
    if (t < 0.5) s.hold(orb(2)); else if (t >= B) s.hold(orb(2), grow(span(t, B, B + 0.4)));
    s.cast(orb(2), [L0, land], t, 0.5, 0.9);
    if (t >= 0.9 && t < P) s.put(orb(2), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(2)));
    if (!s.token) return;
    const k = span(t, P + 0.05, P + 0.9);
    if (k > 0 && k < 1) {
      const e = U.easeOutCubic(k);
      s.drawSprite(`token:${s.token.glyph}`, U.lerp(tx, STAGE.W - 26, e), U.lerp(ty, 22, e) - Math.sin(e * Math.PI) * 30, 1 - 0.2 * e);
    }
    s.text(`+1 ${s.token.glyph}`, STAGE.W - 30, 54, span(t, P + 0.9, P + 2.0), s.token.color, 15);
  } },

  tokens: { len: 4.8, still: 1.5, draw(s, t) {
    const P = 1.0, B = 3.6, land = hx(2, 1);
    s.grid([[orb(0), 0, 0], [orb(1), 1, 0], [orb(2, { token: 1 }), 2, 0, P, B], [orb(2, { token: 5 }), 3, 0, P, B], [orb(3), 4, 0], [orb(1), 5, 0],
      [orb(3), 0, 1], [orb(0), 4, 1]], t);
    s.launcher();
    if (t < 0.5) s.hold(orb(2)); else if (t >= B) s.hold(orb(2), grow(span(t, B, B + 0.4)));
    s.cast(orb(2), [L0, land], t, 0.5, 0.9);
    if (t >= 0.9 && t < P) s.put(orb(2), ...land);
    if (t >= P) s.burst(...land, (t - P) / 0.45, s.orbColor(orb(2)));
    if (!s.token) return;
    // Both fly to the corner, the great one bigger: one plain, one worth five.
    [[2, 1], [3, 5]].forEach(([c, worth], i) => {
      const [tx, ty] = hx(c, 0), k = span(t, P + 0.05 + i * 0.18, P + 0.9 + i * 0.18);
      if (k <= 0 || k >= 1) return;
      const e = U.easeOutCubic(k);
      s.drawSprite(`token:${s.token.glyph}`, U.lerp(tx, STAGE.W - 26, e), U.lerp(ty, 22, e) - Math.sin(e * Math.PI) * 30, (worth > 1 ? 1.35 : 1) * (1 - 0.2 * e));
    });
    s.text(`+6 ${s.token.glyph}`, STAGE.W - 30, 54, span(t, P + 1.1, P + 2.2), s.token.color, 15);
  } },

  // The way to the Star Forge, played out on a little phone screen: home
  // scrolls down to its tile, a tap opens it, a tap on "Cast the sky", and a
  // sky of the player's own builds itself. The still: the tap on the tile.
  forge: { len: 8.6, still: 2.3, draw(s, t) {
    const g = s.ctx;
    const scroll = smooth(span(t, 0.7, 1.75)) * FORGE_SCROLL;
    const slide = smooth(span(t, 2.55, 2.95)), into = smooth(span(t, 3.75, 4.2));
    const shown = span(t, 0, 0.35) * (1 - span(t, 8.0, 8.5));
    const press = (a, b) => span(t, a, a + 0.08) - span(t, b, b + 0.08);
    g.save();
    g.globalAlpha = shown;
    if (slide < 1) {
      g.save();
      g.translate(-70 * slide, 0);
      forgeHome(s, scroll, t >= 1.75 ? 1 : 0, press(2.12, 2.38));
      g.restore();
    }
    if (slide > 0 && into < 1) {
      g.save();
      g.globalAlpha = shown * (1 - into);
      g.translate(STAGE.W * (1 - slide), 0);
      g.translate(190, 160); g.scale(1 + into * 0.35, 1 + into * 0.35); g.translate(-190, -160);
      forgeScreen(s, press(3.42, 3.66));
      g.restore();
    }
    // The sky it casts.
    if (into > 0) {
      const t0 = 3.95, cells = [[1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1]];
      cells.forEach(([c, r], i) => {
        const [x, y] = hx(c, r), at = t0 + 0.15 + i * 0.1;
        s.put(orb((i * 7 + r) % 4), x, y, grow(span(t, at, at + 0.35)));
        if (t >= at && t < at + 0.5) { g.save(); g.fillStyle = s.theme.ui.foil; g.globalAlpha = shown * (1 - span(t, at, at + 0.5)); s.sparkle(x + 12, y - 16, 5); g.restore(); }
      });
      g.save(); g.globalAlpha = shown * into; s.launcher(); g.restore();
      s.hold(orb(2), grow(span(t, t0 + 1.2, t0 + 1.6)), shown);
      s.label('✦ a sky of your own ✦', 130, 96, s.theme.ui.foil, 13, span(t, t0 + 1.3, t0 + 1.7) * shown);
    }
    // The finger: a drag up the page, then a tap on the tile and one on the button.
    const at = U.clamp(t, 0, 3.9);
    const TX = 154, TY = FORGE_TILE_Y - 8, BX = 226, BY = 160; // the taps: the tile's right, clear of its name; the button's end
    const path = [[0.3, 232, 140, 0], [0.62, 232, 140, 1], [1.7, 232, 58, 1], [1.82, 232, 58, 0], [2.08, TX, TY, 0],
      [2.14, TX, TY, 1], [2.4, TX, TY, 0], [2.95, TX, TY + 12, 0], [3.36, BX, BY, 0], [3.44, BX, BY, 1], [3.7, BX, BY, 0]];
    let i = path.findIndex(k => k[0] > at);
    if (i < 0) i = path.length - 1;
    const a = path[Math.max(0, i - 1)], b = path[i], k = b[0] > a[0] ? smooth(U.clamp((at - a[0]) / (b[0] - a[0]), 0, 1)) : 1;
    // What to do, in a word or two, under the finger.
    s.pill('Scroll down the home screen', 118, 160, span(t, 0.4, 0.6) * (1 - span(t, 1.8, 1.95)) * shown);
    s.pill('Tap the Star Forge', 130, 160, span(t, 1.95, 2.1) * (1 - span(t, 2.6, 2.75)) * shown);
    s.pill('Cast your sky', 64, 161, span(t, 2.95, 3.1) * (1 - span(t, 3.75, 3.9)) * shown);
    s.tap(TX, TY, span(t, 2.16, 2.6));
    s.tap(BX, BY, span(t, 3.46, 3.9));
    s.hand(U.lerp(a[1], b[1], k), U.lerp(a[2], b[2], k), U.lerp(a[3], b[3], k), span(t, 0.25, 0.45) * (1 - span(t, 3.75, 4.0)) * shown);
    g.restore();
  } },
};

// Plays the pictures: one animation frame loop for every one on screen. A
// picture off screen, in a hidden card or scrolled away, does not draw; one
// taken out of the page is dropped. With reduced motion each shows one still.
const DEMO_SPRITES = new Map();
const Demos = {
  live: new Set(),
  raf: 0,
  watch: null,
  byCanvas: new WeakMap(),

  make(id, { theme, token } = {}) {
    const cv = document.createElement('canvas');
    const lesson = Lessons.get(id);
    cv.className = 'lesson-demo';
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', lesson ? lesson.title : id);
    if (!SCENES[id]) return cv;
    const stage = Object.assign(Object.create(Game.prototype), KIT, {
      ctx: cv.getContext('2d'), theme, scale: 1, dpr: 1, t: 0, token: token || null, tokenMult: 1, sprites: null,
      shooterX: STAGE.LX, shooterY: STAGE.LY, // where hex orbs look
    });
    const e = { id, cv, stage, scene: SCENES[id], t0: performance.now() / 1000, made: performance.now(), css: 0, still: U.reducedMotion(), drawn: false, seen: false, visible: typeof IntersectionObserver !== 'function' };
    this.live.add(e);
    this.byCanvas.set(cv, e);
    if (!e.visible) {
      this.watch ??= new IntersectionObserver(list => {
        for (const x of list) { const d = this.byCanvas.get(x.target); if (d) d.visible = x.isIntersecting; }
        this.kick();
      });
      this.watch.observe(cv);
    }
    this.kick();
    return cv;
  },

  kick() { if (!this.raf) this.raf = requestAnimationFrame(now => this.frame(now)); },

  frame(now) {
    this.raf = 0;
    let busy = false;
    for (const e of this.live) {
      if (!e.cv.isConnected) {
        if (e.seen || now - e.made > 3000) { this.live.delete(e); this.watch?.unobserve(e.cv); } else busy = true;
        continue;
      }
      e.seen = true;
      if (!e.visible) continue;
      this.paint(e, now / 1000);
      if (!(e.still && e.drawn)) busy = true;
    }
    if (busy) this.kick();
  },

  sprites(theme, px) {
    const key = `${theme.id}@${Math.round(px)}`;
    let sp = DEMO_SPRITES.get(key);
    if (!sp) {
      if (DEMO_SPRITES.size >= 4) DEMO_SPRITES.clear();
      sp = Object.assign(Object.create(Sprites), { cache: new Map(), themeId: null, px: 0 });
      sp.reset(theme, px);
      DEMO_SPRITES.set(key, sp);
    }
    return sp;
  },

  paint(e, sec) {
    const cv = e.cv, css = cv.clientWidth, st = e.stage;
    if (!css) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (css !== e.css || dpr !== st.dpr) {
      e.css = css;
      st.dpr = dpr;
      st.scale = css / STAGE.W;
      cv.width = Math.round(css * dpr);
      cv.height = Math.round(((css * STAGE.H) / STAGE.W) * dpr);
      st.sprites = this.sprites(st.theme, GRID.R * st.scale * dpr);
      e.drawn = false;
    }
    if (e.still && e.drawn) return;
    const sc = e.scene;
    st.t = e.still ? sc.still : sec;
    const g = st.ctx;
    g.setTransform(st.scale * dpr, 0, 0, st.scale * dpr, 0, 0);
    st.backdrop();
    g.save();
    sc.draw(st, e.still ? sc.still : (sec - e.t0) % sc.len);
    g.restore();
    e.drawn = true;
  },
};

