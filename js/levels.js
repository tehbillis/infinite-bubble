'use strict';
// Level generation. Every level is built from a seed, so campaign level N is
// always the same board and the campaign never runs out. Star Forge levels use
// the same generator with a chosen difficulty and a shareable "cosmic code".

const SIGNS = [
  { id: 'aries', name: 'Aries', glyph: '♈', dates: 'Mar 21 – Apr 19', element: 'Fire', trait: 'bold' },
  { id: 'taurus', name: 'Taurus', glyph: '♉', dates: 'Apr 20 – May 20', element: 'Earth', trait: 'steady' },
  { id: 'gemini', name: 'Gemini', glyph: '♊', dates: 'May 21 – Jun 20', element: 'Air', trait: 'curious' },
  { id: 'cancer', name: 'Cancer', glyph: '♋', dates: 'Jun 21 – Jul 22', element: 'Water', trait: 'tender' },
  { id: 'leo', name: 'Leo', glyph: '♌', dates: 'Jul 23 – Aug 22', element: 'Fire', trait: 'radiant' },
  { id: 'virgo', name: 'Virgo', glyph: '♍', dates: 'Aug 23 – Sep 22', element: 'Earth', trait: 'precise' },
  { id: 'libra', name: 'Libra', glyph: '♎', dates: 'Sep 23 – Oct 22', element: 'Air', trait: 'graceful' },
  { id: 'scorpio', name: 'Scorpio', glyph: '♏', dates: 'Oct 23 – Nov 21', element: 'Water', trait: 'mysterious' },
  { id: 'sagittarius', name: 'Sagittarius', glyph: '♐', dates: 'Nov 22 – Dec 21', element: 'Fire', trait: 'adventurous' },
  { id: 'capricorn', name: 'Capricorn', glyph: '♑', dates: 'Dec 22 – Jan 19', element: 'Earth', trait: 'determined' },
  { id: 'aquarius', name: 'Aquarius', glyph: '♒', dates: 'Jan 20 – Feb 18', element: 'Air', trait: 'visionary' },
  { id: 'pisces', name: 'Pisces', glyph: '♓', dates: 'Feb 19 – Mar 20', element: 'Water', trait: 'dreamy' },
];
const signGlyph = sign => sign.glyph + '︎';

// How many casts people need, against the calibration bot, fitted to the
// tuning data to 2026-12-24 (1,060 first tries at levels as they are now,
// 38 players; past level 100, four strong players). The bot ranks levels about
// as well as one player predicts another (their casts correlate 0.52 against
// 0.54 between two players), but it needs ever more casts than people as the
// sky fills with colours and special orbs: about 1.4x people's at levels
// 1-30, 3x from level 100. Its one-move lookahead misses what people plan for
// (one orb holding up the whole sky), most of all on familiar levels, tall
// skies and Full Moons.
const PEOPLE = {
  // People's median casts as a share of the bot's median game, by level
  // (plain skies). The full step to the targets is 0.36 at level 120 and
  // 0.34 from 150; this is half of it (in casts, from where v24 was), as
  // in December: past level 100 the data comes from a few strong players.
  points: [[11, 0.72], [50, 0.63], [120, 0.52], [150, 0.49]],
  share(n) {
    const p = this.points;
    if (n <= p[0][0]) return p[0][1];
    for (let i = 1; i < p.length; i++) if (n <= p[i][0]) return U.lerp(p[i - 1][1], p[i][1], (n - p[i - 1][0]) / (p[i][0] - p[i - 1][0]));
    return p[p.length - 1][1];
  },
  // The bot over-counts some skies more than plain ones (median people/bot
  // casts from level 100, relative to plain skies at 0.34).
  kind: { clear: 1, rescue: 0.75, reveal: 0.62, descend: 0.83, boss: 0.65 },
  // How far above people's median casts a level's casts must be for a share
  // `pass` of first tries to be won: the spread of people's casts around
  // their median, pooled over every level (a target of 25% sits at 0.63 of
  // the median, 90% at 2.35 of it).
  spreads: [[0.25, 0.63], [0.4, 0.86], [0.5, 1], [0.65, 1.26], [0.8, 1.6], [0.9, 2.35]],
  spread(pass) {
    const p = this.spreads;
    if (pass <= p[0][0]) return p[0][1];
    for (let i = 1; i < p.length; i++) if (pass <= p[i][0]) return Math.exp(U.lerp(Math.log(p[i - 1][1]), Math.log(p[i][1]), (pass - p[i - 1][0]) / (p[i][0] - p[i - 1][0])));
    return p[p.length - 1][1];
  },
};

const DIFFICULTIES = {
  gentle: { id: 'gentle', label: 'Gentle', icon: '🌙', heat: 0.08, pass: 0.85, blurb: 'A calm night sky. Few colours, generous casts.' },
  mystic: { id: 'mystic', label: 'Mystic', icon: '✦', heat: 0.38, pass: 0.6, blurb: 'More colours, tombstones and one special orb.' },
  // pass: share of first attempts a typical player should win (see
  // Levels.calibrate); descend: chance a still sky has a descending veil.
  wicked: { id: 'wicked', label: 'Wicked', icon: '☠', heat: 0.8, pass: 0.4, descend: 0.5, blurb: 'Thorns, tight casts and a few nasty surprises.' },
  nightmare: { id: 'nightmare', label: 'Nightmare', icon: '👁', heat: 1.04, pass: 0.25, descend: 0.5, blurb: 'Thorns, shifting orbs and worse. Only the stars can save you now.' },
};

// Special orbs and blockers, in the order the campaign introduces them. `from`
// is the level where each first appears (with its intro tip); `count` is how
// many a level gets, from [first appearance, ~160 levels later]. Eclipse is a
// whole-sky effect rather than an orb.
// Special orbs, one new kind with each constellation (ten levels) once the
// powerups have all arrived (js/storage.js). `from` is the first level of
// its constellation.
const CONSTELLATION = 10;
// The first level of each kind of sky (each has a lesson there). New things
// arrive at least three levels apart (js/lessons.js has the whole order).
const INTRO = { rescue: 14, stones: 27, reveal: 34, descend: 58 };
const OBSTACLES = [
  { id: 'crystal', from: 41, count: [3, 8] }, // shell cracks when a shot lands beside it
  { id: 'lock', from: 51, count: [3, 7] }, // thorns break when a pop lands beside it
  { id: 'veil', from: 61, count: [4, 10] }, // colour hidden until a pop beside it
  { id: 'shift', from: 71, count: [1, 3] }, // changes colour every cast
  { id: 'timer', from: 81, count: [1, 3] }, // hourglass: free it in time for +casts
  { id: 'hex', from: 91, count: [2, 4] }, // touch it without popping: next orb cursed
  { id: 'cauldron', from: 101, count: [1, 2] }, // fills from pops beside it, spills a Prism
  { id: 'mirror', from: 111, count: [2, 4] }, // bounces shots
  { id: 'shade', from: 121, count: [1, 3] }, // nightshade: spreads, withers when popped beside
  { id: 'wander', from: 131, count: [2, 4] }, // flies to a new spot every cast
  { id: 'eclipse', from: 141, count: [1, 1] }, // the sky darkens until the sun orb is freed
];
const HOURGLASS_CASTS = 8;
const obstacleCount = (id, t) => {
  const [a, b] = OBSTACLES.find(o => o.id === id).count;
  return Math.round(U.lerp(a, b, U.clamp(t, 0, 1)));
};

const PATTERNS = {
  full: () => true,
  pyramid: (x, y) => Math.abs(x - 0.5) <= 0.52 - y * 0.42,
  funnel: (x, y) => Math.abs(x - 0.5) <= 0.12 + y * 0.4 || y < 0.15,
  diamond: (x, y) => Math.abs(x - 0.5) * 1.6 + Math.abs(y - 0.5) <= 0.62,
  moon: (x, y, px, py) => (px - 0.5) ** 2 + (py - 0.42) ** 2 < 0.21 && (px - 0.68) ** 2 + (py - 0.34) ** 2 > 0.12,
  heart: (x, y) => {
    const X = (x - 0.5) * 2.5, Y = (0.42 - y) * 2.6;
    return (X * X + Y * Y - 1) ** 3 - X * X * Y ** 3 <= 0;
  },
  eye: (x, y) => Math.abs(y - 0.5) < 0.5 * (1 - (2 * x - 1) ** 2) + 0.05,
  rings: (x, y, px, py) => Math.floor(Math.hypot(px - 0.5, py - 0.15) * 9) % 2 === 0,
  waves: (x, y, px, py, r) => (r + Math.round(Math.sin(x * Math.PI * 2.5) * 1.5) + 8) % 4 !== 3,
  columns: (x, y, px, py, r) => Math.floor(x * 5.5) % 2 === 0 || r < 2,
  hourglass: (x, y) => Math.abs(x - 0.5) <= 0.14 + Math.abs(y - 0.5) * 0.85,
  checker: (x, y, px, py, r, c) => (Math.floor(r / 2) + Math.floor(c / 2)) % 2 === 0 || r === 0,
  star: (x, y, px, py) => {
    const dx = px - 0.5, dy = py - 0.45;
    const a = Math.atan2(dy, dx), d = Math.hypot(dx, dy);
    const k = Math.cos(5 * (a + Math.PI / 2)) * 0.5 + 0.5;
    return d < 0.22 + 0.24 * Math.pow(k, 3);
  },
  wings: (x, y) => {
    const dx = Math.abs(x - 0.5);
    return (dx < 0.08 && y < 0.7) || (dx >= 0.08 && y < 0.15 + dx * 1.1 - Math.abs(Math.sin(dx * 14)) * 0.12);
  },
  crown: (x, y) => y > 0.45 ? Math.abs(x - 0.5) < 0.45 : y < 0.12 || Math.abs(Math.sin(x * Math.PI * 3)) > 0.55 + y * 0.6 || y > 0.35,
  spiral: (x, y, px, py) => {
    const dx = px - 0.5, dy = py - 0.35;
    const d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    return py < 0.06 || Math.abs(((d * 26 - a) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI) > 1.3;
  },
  twinmoons: (x, y, px, py) => ((px - 0.27) ** 2 + (py - 0.34) ** 2 < 0.075 && (px - 0.36) ** 2 + (py - 0.28) ** 2 > 0.035)
    || ((px - 0.73) ** 2 + (py - 0.34) ** 2 < 0.075 && (px - 0.64) ** 2 + (py - 0.28) ** 2 > 0.035) || py < 0.05,
  lantern: (x, y) => (y < 0.1 && Math.abs(x - 0.5) < 0.12) || (y >= 0.1 && Math.abs(x - 0.5) < 0.18 + Math.sin(U.clamp((y - 0.1) / 0.85, 0, 1) * Math.PI) * 0.3),
  cauldron: (x, y) => (y > 0.25 && Math.abs(x - 0.5) < 0.42 - (y - 0.62) ** 2 * 1.1) || (y <= 0.12 && Math.abs(x - 0.5) < 0.45),
};
const STATIC_PATTERNS = ['full', 'pyramid', 'diamond', 'moon', 'heart', 'eye', 'rings', 'waves', 'columns', 'hourglass', 'checker', 'star', 'funnel', 'cauldron', 'wings', 'crown', 'spiral', 'twinmoons', 'lantern'];
const BOSS_PATTERNS = ['moon', 'eye', 'star', 'heart', 'cauldron', 'wings', 'crown', 'lantern'];
const REVEAL_PATTERNS = ['full', 'waves', 'columns', 'checker', 'full', 'hourglass', 'spiral', 'lantern'];

const Levels = {
  // Pre-baked results for the first campaign levels (js/calibration.js), plus
  // anything calibrated this session.
  // A sixth value marks a layout that re-rolls: 0 the bot failed it, 2 a
  // strong player wins it in a cast or two.
  calibrated: new Map(typeof CALIBRATION !== 'undefined' ? Object.entries(CALIBRATION).map(([k, v]) => [k, { shots: v[0], botUsed: v[1], starScores: [0, v[2], v[3]], descendEvery: v[4], botWon: v[5] !== 0, quick: v[5] === 2 }]) : []),

  // Parameters for campaign level n (1-based). Each 10-level chapter belongs to
  // a zodiac sign; difficulty rises through the chapter, peaks at the full-moon
  // boss, then eases off at the start of the next chapter.
  campaign(n) {
    const chapter = Math.floor((n - 1) / 10);
    const pos = ((n - 1) % 10) + 1;
    const sign = SIGNS[chapter % 12];
    const cycle = Math.floor(chapter / 12) + 1;
    const base = Math.min(0.92, 0.03 + Math.pow((n - 1) / 160, 0.85));
    const wave = [0, 0.02, 0.04, 0.03, 0.06, 0.05, 0.08, 0.07, 0.09, 0.14][pos - 1];
    const heat = Math.min(1.1, base + wave);
    const rng = U.rng(U.hash('campaign-layout-' + n));

    // Each kind of sky waits for its first level (INTRO), which always has it.
    let layout = 'static', objective = 'clear', descend = false;
    const rescue = n >= INTRO.rescue, reveal = n >= INTRO.reveal;
    const slot = n === INTRO.rescue ? 'rescue' : n === INTRO.reveal ? 'reveal' : n === INTRO.descend ? 'descend'
      : [null, 'clear', 'clear', 'rescue', 'reveal', 'clear', 'clear', 'reveal', 'descend', 'rescue', 'boss'][pos];
    if (slot === 'rescue' && rescue) objective = 'rescue';
    if (slot === 'reveal' && reveal) { layout = 'reveal'; objective = 'rescue'; }
    if (slot === 'descend') descend = n >= INTRO.descend;
    if (slot === 'boss') {
      if (chapter % 2 === 0 && reveal) { layout = 'reveal'; objective = 'rescue'; } else objective = rescue && rng() < 0.5 ? 'rescue' : 'clear';
    }
    const boss = pos === 10;
    // Difficulty as a target pass rate (the share of first attempts a typical
    // player wins), the way mobile puzzle games tune it: near-certain while
    // the first levels teach, then a sawtooth in each constellation, easier
    // at its start and harder towards its end, peaking at the Full Moon, the
    // one hard level in ten. The curve settles into its full shape by level 150.
    const settle = Math.min(1, Math.max(0, n - 10) / 140);
    const pass = n < 10 ? 0.95
      : boss ? U.lerp(0.5, 0.25, settle)
      : U.lerp(U.lerp(0.9, 0.65, settle), U.lerp(0.75, 0.4, settle), (pos - 1) / 8);
    // People need far fewer casts than the bot (PEOPLE, from the tuning
    // data). The first constellation was on target and keeps the bot's own
    // casts; after it, a level's casts come from people's share of the bot's
    // median game, for its place in the campaign and its kind of sky.
    const kind = boss ? 'boss' : layout === 'reveal' ? 'reveal' : objective === 'rescue' ? 'rescue' : descend ? 'descend' : 'clear';
    const people = n <= CONSTELLATION ? null : Math.round(PEOPLE.share(n) * PEOPLE.kind[kind] * 100) / 100;
    // Special orbs: a new kind is in every level of the constellation it
    // arrives with. Its first level has it alone, not even tombstones (its
    // lesson shows there); the other nine may have one older kind with it.
    // After that it is mixed at random into later levels: one kind at a time
    // to level 150, two to 300, three after that, with some plain levels for
    // breathing room. Own RNG, so levels before the first one don't change.
    const obstacles = {};
    const orng = U.rng(U.hash('campaign-obstacles-' + n));
    const fresh = OBSTACLES.find(o => n >= o.from && n < o.from + CONSTELLATION);
    const known = OBSTACLES.filter(o => n >= o.from + CONSTELLATION);
    const kinds = (n < 150 ? 1 : n < 300 ? 2 : 3) + (boss && n >= 150 ? 1 : 0);
    if (fresh) obstacles[fresh.id] = obstacleCount(fresh.id, (n - fresh.from) / 160);
    const first = !!fresh && n === fresh.from;
    const extra = first ? 0 : known.length && orng() < (fresh ? 0.5 : 0.8) ? kinds : 0;
    for (const o of U.shuffle(orng, known).slice(0, Math.min(known.length, extra))) obstacles[o.id] = obstacleCount(o.id, (n - o.from) / 160);
    const signLabel = cycle > 1 ? `${sign.name} ${U.roman(cycle)}` : sign.name;
    return {
      seed: U.hash('campaign-' + n),
      heat, layout, objective, descend, boss, pass, people,
      stones: n >= INTRO.stones && !first, obstacles,
      pattern: boss && layout === 'static' ? U.pick(rng, BOSS_PATTERNS) : null,
      title: boss ? `Full Moon in ${sign.name}` : `${signLabel} · ${pos}`,
      sign, n, chapter, pos, cycle,
    };
  },

  // Parameters for a Star Forge level.
  forge({ difficulty = 'mystic', layout = 'any', objective = 'any', code }) {
    const diff = DIFFICULTIES[difficulty] || DIFFICULTIES.mystic;
    const seed = U.hash(`forge-${diff.id}-${code}`);
    const rng = U.rng(seed ^ 0x9e3779b9);
    // A tall sky is always about freeing familiars, so with "Clear all" a
    // Surprise sky is a still one. (The roll is made either way, so the rest
    // of the sky is the same.)
    const lay = layout === 'any' ? (rng() < 0.4 && objective !== 'clear' ? 'reveal' : 'static') : layout;
    let obj = objective === 'any' ? (rng() < 0.5 ? 'clear' : 'rescue') : objective;
    if (lay === 'reveal') obj = 'rescue';
    // Special orbs: Mystic gets one gentle kind, Wicked always has thorns
    // plus two more, Nightmare thorns and shifting orbs plus three more.
    const obstacles = {};
    const others = U.shuffle(rng, OBSTACLES.filter(o => o.id !== 'lock' && o.id !== 'shift'));
    const add = (id, t) => { obstacles[id] = obstacleCount(id, t); };
    if (diff.id === 'mystic') add(U.pick(rng, ['crystal', 'veil', 'timer', 'lock']), 0);
    if (diff.id === 'wicked') { add('lock', 0.4); others.slice(0, 2).forEach(o => add(o.id, 0.4)); }
    if (diff.id === 'nightmare') { add('lock', 0.8); add('shift', 1); others.slice(0, 3).forEach(o => add(o.id, 0.8)); }
    return {
      seed, heat: diff.heat + rng() * 0.08, layout: lay, objective: obj,
      descend: lay === 'static' && rng() < (diff.descend || 0),
      stones: diff.heat >= 0.3, boss: false, pattern: null,
      obstacles, pass: diff.pass,
      title: `${diff.label} · ${code}`, difficulty: diff.id, code,
    };
  },

  randomCode(rng = Math.random) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let s = '';
    for (let i = 0; i < 5; i++) s += alphabet[Math.floor(rng() * alphabet.length)];
    return s;
  },

  // The tutorial: tiny skies before a new player's first level, one idea
  // each, with casts to spare (see startPractice in js/ui.js, which puts each
  // one's lessons up first). `queue` deals the first orbs, so each plays out
  // as planned; after it, orbs come as in any level.
  // 1 First casts: three orbs of one colour at one end of the top row and two
  //   at the other. A cast beside the two makes three and pops them.
  // 2 Swap: a pair of each of two colours. The orb held matches one pair and
  //   the one waiting the other, which glows until it's tapped.
  // 3 Let them fall: two orbs hang from the top and hold up a cluster, a
  //   golden orb in it; a festival's treasures too while one runs (great:
  //   what a great one is worth). Popping the two drops the lot.
  // 4 Combos: four pairs, and an orb for each in turn: ×1, ×2, ×3, ×4.
  // 5 Casts to spare: two pairs and eight casts. Those left pay at the win.
  // n: 1 on the first, so the game shows how to cast, as it does on level 1;
  // 3 after it, for quick hints.
  TUTORIAL: [
    { title: 'First casts', cheer: 'You’ve got it!', shots: 10 },
    { title: 'Change your mind', cheer: 'Nicely done!', shots: 6, queue: [1, 0], teachSwap: true },
    { title: 'Let them fall', cheer: 'What a drop!', shots: 6, queue: [0, 0, 0] },
    { title: 'Combos', cheer: 'Combo ×4!', shots: 10, queue: [0, 1, 2, 3] },
    { title: 'Casts to spare', cheer: 'Ready for the stars!', shots: 8, queue: [0, 1], cashIn: true, starScores: [0, 500, 650] },
  ],

  // Lesson skies: a lesson with a sky of its own (`sky` in js/lessons.js) is
  // played there just before the campaign level it is due on (see
  // startLessonSky in js/ui.js). After level 10 come the more advanced ones.
  // skill: two orbs at the top hold everything up, and a staircase of orbs
  //   seals them off but for one gap narrower than an orb. Threading it (a
  //   bank off the right wall) pops the two and brings the whole sky down.
  //   skillAssist: the aim snaps onto the line through the gap (js/game.js).
  // rescue: two familiars, one hanging under an orb from a pair, one right
  //   under a pair; an orb for each pair in turn.
  LESSON_SKIES: {
    skill: { title: 'Through the gap', cheer: 'Threaded!', shots: 6, queue: [0, 0, 0, 0, 0, 0], skillAssist: true,
      cells: [[0, 1, 0], [0, 2, 0], [1, 0, 1], [2, 0, 1], [1, 2, 1], [3, 0, 2], [3, 1, 3], ...[3, 4, 5, 6, 7, 8, 9, 10].map((c, i) => [2, c, i % 2 ? 2 : 3])] },
    rescue: { title: 'Free the familiars', cheer: 'Home at last!', shots: 6, queue: [0, 1], objective: 'rescue',
      cells: [[0, 1, 0], [0, 2, 0], [1, 1, 2], [2, 1, -1, { kind: 'spirit' }], [0, 8, 1], [0, 9, 1], [1, 8, -1, { kind: 'spirit' }]] },
  },

  lessonSky(id) {
    const sky = this.LESSON_SKIES[id], board = new Board(0);
    for (const [r, c, color, more] of sky.cells) board.set(r, c, { color, kind: 'n', ...more });
    return this.practiceLevel(board, { ...sky, n: 3 });
  },

  // A practice sky's level: no calibration, casts to spare, nothing kept.
  practiceLevel(board, sky) {
    const palette = [...new Set(board.cells().map(([, , o]) => o.color).filter(k => k >= 0))].sort((a, b) => a - b);
    return {
      practice: true, n: sky.n, title: sky.title, cheer: sky.cheer,
      layout: 'static', objective: sky.objective || 'clear', board, palette, spirits: board.count(o => o.kind === 'spirit'), count: board.count(),
      shots: sky.shots, starScores: sky.starScores || [0, 35, 70], descendEvery: 0, eclipseEvery: 0, helpfulness: 1,
      queue: sky.queue || [], teachSwap: !!sky.teachSwap, cashIn: !!sky.cashIn, skillAssist: !!sky.skillAssist,
    };
  },

  practice(step = 1, { great = 0 } = {}) {
    const board = new Board(0);
    const put = (r, c, color, more) => board.set(r, c, { color, kind: 'n', ...more });
    const R = GRID.COLS - 1;
    const sky = this.TUTORIAL[step - 1];
    if (step === 1) {
      for (const c of [0, 1, 2, R - 1, R]) put(0, c, 0);
    } else if (step === 2 || step === 5) {
      put(0, 0, 0); put(0, 1, 0); put(0, R - 1, 1); put(0, R, 1);
    } else if (step === 3) {
      put(0, 3, 0); put(1, 3, 0); // the two it all hangs from
      // (Not colour 1: in the default theme it's the gold one, and the golden orb wouldn't stand out.)
      const cluster = [[1, 4, 3], [1, 5, 2], [1, 6, 3], [2, 5, 2], [2, 6, 3, { kind: 'star' }], [2, 7, 2], [3, 5, 3], [3, 6, 2]];
      for (const [r, c, color, more] of cluster) put(r, c, color, more);
      if (great) { board.get(1, 6).token = 1; board.get(3, 6).token = great; }
    } else {
      [[0, 1], [3, 4], [6, 7], [9, 10]].forEach(([a, b], k) => { put(0, a, k); put(0, b, k); });
    }
    return this.practiceLevel(board, { ...sky, n: step === 1 ? 1 : 3 });
  },

  // Build the actual board from parameters.
  generate(p, { calibrate = true, follow = true } = {}) {
    const rng = U.rng(p.seed);
    const h = U.clamp(p.heat, 0, 1.1);
    const numColors = h < 0.06 ? 3 : h < 0.22 ? 4 : h < 0.98 ? 5 : 6;
    const palette = U.shuffle(rng, [0, 1, 2, 3, 4, 5, 6]).slice(0, numColors).sort((a, b) => a - b);
    const cluster = U.lerp(0.62, 0.4, Math.min(1, h));
    const reveal = p.layout === 'reveal';

    let rows = reveal
      ? Math.round(U.lerp(12, 20, Math.min(1, h))) + U.randInt(rng, 0, 2)
      : Math.round(U.lerp(5, 10, Math.min(1, h))) + U.randInt(rng, 0, 1);
    if (p.descend) rows = Math.max(5, rows - 3);
    if (p.boss && !reveal) rows += 1;

    const patternName = p.pattern || (reveal
      ? U.pick(rng, REVEAL_PATTERNS)
      : (p.n && p.n <= 2 ? 'full' : U.pick(rng, STATIC_PATTERNS)));
    const pattern = PATTERNS[patternName];

    const board = new Board(0);
    const usableW = GRID.W - 2 * GRID.R;
    const totalH = Math.max(1, (rows - 1) * GRID.RH);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < board.rowLen(r); c++) {
        const x = (board.x(r, c) - GRID.R) / usableW;
        const y = rows > 1 ? r / (rows - 1) : 0;
        const py = (r * GRID.RH) / (reveal ? GRID.W : Math.max(totalH, GRID.W * 0.6));
        let on = pattern(x, y, x, py, r, c);
        if (reveal && on && r > 2 && rng() < 0.04) on = false; // little pockets
        if (on) board.set(r, c, { color: 0, kind: 'n' });
        else board.set(r, c, null);
      }
    }
    this.anchor(board, rng);
    board.trim();

    // Colour the orbs: clustered so early levels have juicy groups.
    for (let r = 0; r < board.rows.length; r++) {
      for (let c = 0; c < board.rowLen(r); c++) {
        const orb = board.get(r, c);
        if (!orb) continue;
        const prev = board.neighbors(r, c)
          .filter(([nr, nc]) => nr < r || (nr === r && nc < c))
          .map(([nr, nc]) => board.get(nr, nc))
          .filter(o => o && o.color >= 0);
        orb.color = prev.length && rng() < cluster ? U.pick(rng, prev).color : U.pick(rng, palette);
      }
    }

    const cells = board.cells();
    const lowerCells = cells.filter(([r]) => r >= 2);

    // Tombstones: can't be matched, only dropped or blasted.
    if (p.stones && h > 0.12) {
      const nStones = Math.round(U.lerp(2, 10, U.clamp((h - 0.12) / 0.9, 0, 1)) * (reveal ? 1.6 : 1));
      for (const [, , orb] of U.shuffle(rng, lowerCells).slice(0, nStones)) {
        orb.color = -1; orb.kind = 'stone';
      }
    }

    // Special orbs and blockers (see OBSTACLES). Placed on plain orbs only.
    const obs = p.obstacles || {};
    const plain = o => o.kind === 'n' && !o.lock && !o.shift && !o.crystal && !o.veil && !o.hex && !o.timer && !o.wander;
    // Small boards get proportionally fewer, so no kind is crowded out:
    // at most ~40% of the plain orbs become special.
    const wanted = Object.entries(obs).filter(([id]) => id !== 'eclipse')
      .reduce((n, [id, v]) => n + v * (reveal && !FIXED_BLOCKERS.has(id) ? 1.5 : 1), 0);
    const room = board.count(plain) * 0.4;
    const fit = wanted > room ? room / wanted : 1;
    const place = (id, filter, apply) => {
      if (!obs[id]) return;
      const want = Math.max(1, Math.round(obs[id] * (reveal && !FIXED_BLOCKERS.has(id) ? 1.5 : 1) * fit));
      const pool = board.cells().filter(([r, c, o]) => plain(o) && filter(r, c));
      for (const [, , orb] of U.shuffle(rng, pool).slice(0, want)) apply(orb);
    };
    const nRows = board.rows.length;
    // Fixed blockers first: they need particular rows.
    place('mirror', r => r >= 2 && r <= Math.max(2, nRows - 2), o => { o.kind = 'mirror'; o.color = -1; });
    place('shade', r => r >= Math.max(2, nRows - 5), o => { o.kind = 'shade'; o.color = -1; });
    place('cauldron', r => r >= 2, o => { o.kind = 'cauldron'; o.color = -1; o.charge = 0; });
    place('timer', r => r >= Math.max(2, nRows - 6), o => { o.timer = HOURGLASS_CASTS; });
    place('crystal', r => r >= 1, o => { o.crystal = rng() < 0.35 ? 2 : 1; });
    place('lock', r => r >= 1, o => { o.lock = 1; });
    place('veil', r => r >= 1, o => { o.veil = true; });
    place('shift', r => r >= 2, o => { o.shift = true; });
    place('hex', r => r >= 1, o => { o.hex = true; });
    place('wander', r => r >= 2, o => { o.wander = true; });

    // Spirits (familiars) to rescue: freed when they fall.
    let spirits = 0;
    if (p.objective === 'rescue') {
      const want = reveal ? 4 + Math.floor(h * 5) : 3 + Math.floor(h * 3);
      const candidates = lowerCells.filter(([, , o]) => plain(o));
      let picks;
      if (reveal) {
        const topBand = candidates.filter(([r]) => r <= Math.max(4, rows * 0.3));
        const rest = candidates.filter(([r]) => r > Math.max(4, rows * 0.3));
        const nTop = Math.ceil(want / 2);
        picks = U.shuffle(rng, topBand).slice(0, nTop).concat(U.shuffle(rng, rest).slice(0, want - nTop));
      } else {
        picks = U.shuffle(rng, candidates.filter(([r]) => r >= Math.min(2, rows - 1))).slice(0, want);
      }
      for (const [, , orb] of picks) { orb.color = -1; orb.kind = 'spirit'; spirits++; }
    }
    const objective = spirits ? p.objective : 'clear';

    // Bonus stardust orbs.
    const stars = U.randInt(rng, 1, 3);
    for (const [, , orb] of U.shuffle(rng, cells.filter(([, , o]) => plain(o))).slice(0, stars)) orb.kind = 'star';

    const count = board.count();
    const level = {
      ...p,
      objective, board, palette, spirits, count, patternName,
      descendEvery: p.descend ? Math.round(U.lerp(10, 6, Math.min(1, h))) : 0,
      eclipseEvery: obs.eclipse ? 7 : 0,
      helpfulness: U.lerp(0.7, 0.4, Math.min(1, h)) - (h > 1 ? 0.08 : 0),
    };
    if (calibrate) {
      this.calibrate(level, h);
      // The bot couldn't solve it, or it falls in a cast or two: re-roll from a
      // derived seed (still deterministic).
      if ((!level.botWon || level.quick) && (p.attempt || 0) < 3) return this.generate({ ...p, seed: (p.seed + 0x9e3779b9) >>> 0, attempt: (p.attempt || 0) + 1 });
    } else {
      this.estimate(level, h);
      // Known to re-roll (from the table, or calibrated this session): follow
      // it, so a preview shows the sky that will be played (follow: false,
      // for the bake, gives this one attempt).
      if (follow && !level.estimated && (!level.botWon || level.quick) && (p.attempt || 0) < 3) return this.generate({ ...p, seed: (p.seed + 0x9e3779b9) >>> 0, attempt: (p.attempt || 0) + 1 }, { calibrate: false });
    }
    return level;
  },

  // Let a "typical player" bot play the level, then set the casts allowed and
  // the star thresholds from its result. Keeps difficulty consistent across
  // every random layout instead of guessing from the orb count.
  key(level) { return `${level.seed}|${level.layout}|${level.objective}|${level.descend ? 1 : 0}|${level.count}${level.pass ? '|p' + Math.round(level.pass * 100) : ''}${level.people ? '|h' + Math.round(level.people * 100) : ''}${level.obstacles && Object.keys(level.obstacles).length ? '|' + Object.entries(level.obstacles).map(([k, v]) => k + v).join('') : ''}`; },

  // Quick guess used for previews before the bot has played the level.
  estimate(level, h) {
    const hit = this.calibrated.get(this.key(level));
    if (hit) { Object.assign(level, hit); return; }
    level.shots = Math.max(8, Math.ceil(level.count / U.lerp(2.4, 3.2, Math.min(1, h))) + 3);
    level.starScores = [0, level.count * 15 + level.shots * 30, level.count * 20 + level.shots * 50];
    level.estimated = true;
  },

  // Casts are set to hit the level's target pass rate (level.pass): a
  // typical-player bot plays it RUNS times with no cast limit. Bots rank
  // levels well but don't predict people's casts, so on campaign levels
  // after the first constellation (level.people) the casts are its median
  // game scaled to people's (PEOPLE), times the spread of people's casts for
  // the target. Elsewhere (the first constellation, Star Forge, the Weekly
  // Sky) they're where that share of the bot's own games would have been
  // won. A level is re-rolled if a strong player can't win it at all, or
  // can win it in a cast or two. Stars come from the median game, at
  // people's casts.
  calibrate(level, h) {
    const key = this.key(level);
    const hit = this.calibrated.get(key);
    if (hit) { Object.assign(level, hit); return; }
    const RUNS = 6;
    const cap = level.count * 2 + 10;
    const play = (seed, skill = 0.6) => Solver.play(level, { skill, seed, angles: 36, maxShots: cap });
    const seeds = Array.from({ length: RUNS }, (_, i) => level.seed ^ (0x51 + i * 0x2f));
    let runs = seeds.map(k => play(k));
    if (level.descendEvery && runs.some(r => r.danger)) {
      level.descendEvery += 3; // too punishing: slow the veil down
      runs = seeds.map(k => play(k));
    }
    let won = runs.filter(r => r.won);
    let room = 1;
    if (!won.length) {
      // The typical player never wins it: keep it only if a strong player can.
      won = seeds.slice(0, 3).map(k => play(k ^ 0x5a5a, 0.95)).filter(r => r.won);
      room = 1.15; // casts from the strong player's games, with a little room
    }
    level.botWon = won.length > 0;
    // A sky a strong player brings down in one or two casts (one shot drops
    // it all, or frees every familiar) is no puzzle, and the typical bot,
    // missing that shot, would allow far more casts than it needs. Players
    // won such levels in a cast and a few seconds. It depends on the orbs
    // dealt, so a dozen deals are tried: cheaper than one full bot game.
    // Two real casts: an hourglass's extra casts don't stretch the limit.
    level.quick = Array.from({ length: 12 }, (_, i) => i).some(i => Solver.play(level, { skill: 0.95, seed: level.seed ^ (0x77 + i * 0x35), angles: 40, maxShots: 2, hourglass: false }).won);
    let used, base, left, budget;
    if (won.length) {
      const sorted = won.map(r => r.used).sort((a, b) => a - b);
      const mid = won.sort((a, b) => a.used - b.used)[Math.floor((won.length - 1) / 2)];
      used = mid.used;
      base = mid.score;
      left = mid.left || 0;
      // The casts at which a share `pass` of the games are won: games lost
      // even with no limit count as needing more than the most any win took.
      const all = runs.map(r => (r.won ? r.used : Infinity)).sort((a, b) => a - b);
      const most = sorted[sorted.length - 1];
      const at = q => { const v = all[q]; return v === Infinity ? most * 1.25 : v; };
      const q = U.clamp(level.pass ?? 0.6, 0, 1) * (all.length - 1);
      budget = room > 1 ? U.lerp(sorted[0], most, 0.5) * room : U.lerp(at(Math.floor(q)), at(Math.ceil(q)), q - Math.floor(q));
    } else {
      used = budget = level.count / U.lerp(2.2, 3.2, Math.min(1, h));
      base = level.count * 15;
      left = 0;
    }
    // A safety net only: the targets set the difficulty, not the board's size.
    const lo = level.layout === 'reveal' ? 8 : level.objective === 'rescue' ? 7 : 5;
    const bound = (v, scale = 1) => U.clamp(v * scale, Math.max(3, (level.count * scale) / lo), cap);
    used = bound(used);
    // People need fewer casts than the bot (PEOPLE, from the tuning data):
    // the casts allowed and their safety net are scaled to people, and so are
    // the casts the star scores expect to be used.
    const scale = level.people || 1;
    if (level.people) budget = used * PEOPLE.spread(level.pass ?? 0.6);
    level.shots = Math.min(99, Math.max(8, Math.ceil(bound(budget, scale))));
    level.botUsed = Math.round(used);
    const expected = used * scale;
    // Score = play points + 100 per unused cast + 10 per orb left on rescue levels.
    // ★★★ asks for 1.3× the median game's play points: whole-number combos
    // (×2 to ×5) spread good players' scores further from the median than the
    // old quarter steps did, and 1.3 keeps a strong player's share of ★★★
    // where it was (24% in tools' bot games on levels 12 to 200).
    const s2 = base * 0.9 + left * 8 + Scoring.CAST_LEFT * Math.max(0, level.shots - expected * 1.15);
    const s3 = base * 1.3 + left * 10 + Scoring.CAST_LEFT * Math.max(0, level.shots - expected * 0.85);
    level.starScores = [0, Math.round(s2 / 10) * 10, Math.round(Math.max(s3, s2 * 1.2) / 10) * 10];
    const { shots, botUsed, starScores, descendEvery, botWon, quick } = level;
    this.calibrated.set(key, { shots, botUsed, starScores, descendEvery, botWon, quick });
  },

  // Remove floating islands by hanging them from the ceiling on "chains" of orbs.
  anchor(board, rng) {
    for (let guard = 0; guard < 40; guard++) {
      const floating = board.floating();
      if (!floating.length) return;
      // Topmost floating cell: climb from it to the ceiling.
      let [r, c] = floating.reduce((best, cell) => (cell[0] < best[0] ? cell : best));
      while (r > 0) {
        const ups = board.neighbors(r, c).filter(([nr]) => nr === r - 1);
        const occupied = ups.find(([nr, nc]) => board.get(nr, nc));
        if (occupied) break;
        [r, c] = U.pick(rng, ups);
        board.set(r, c, { color: 0, kind: 'n' });
      }
    }
    // Safety net: drop anything still floating.
    board.remove(board.floating());
  },
};

if (typeof module !== 'undefined') module.exports = { Levels, SIGNS, DIFFICULTIES, OBSTACLES, CONSTELLATION };
