'use strict';
// The Wheel of the Year and the sky's own calendar. Each of the eight sabbats
// is a limited-time festival: a theme to try (and keep, by finishing its
// track), an effect over the sky, and a collectible that appears on orbs.
// Also the moon's phase (drawn in the sky), full-moon esbats and the sun's
// zodiac season, which pay stardust bonuses. Dates are Northern Hemisphere.

const DAY_MS = 86400000;

// month/day: the sabbat itself. The festival runs from `lead` days before it
// to `tail` days after. overlay: the effect drawn over the sky (see Sky).
// arcana: the tarot trump that stands for the sabbat on its festival card.
const FESTIVALS = [
  {
    id: 'yule', name: 'Yule', month: 12, day: 21, lead: 16, tail: 11, icon: '❄️',
    arcana: { n: 'IX', name: 'The Hermit', meaning: 'A lantern carried through the longest night.' },
    overlay: { type: 'snow', n: 70 },
    token: { glyph: '☀️', name: 'sun sparks', one: 'sun spark', color: '#ffd34d' },
    lore: 'The winter solstice: the longest night of the year, and the moment the sun is reborn. From here the days grow longer.',
    quest: 'Gather sun sparks from the sky to light the way through the longest night.',
    readings: ['The longest night is here, and the sun is already on its way back to you.', 'Light a candle against the dark: what you kindle now grows with the returning sun.'],
  },
  {
    id: 'imbolc', name: 'Imbolc', month: 2, day: 1, lead: 14, tail: 5, icon: '🕯️',
    arcana: { n: 'XVII', name: 'The Star', meaning: 'Brigid’s well, and hope poured out.' },
    overlay: { type: 'snow', n: 30 },
    token: { glyph: '🕯️', name: 'Brigid’s candles', one: 'Brigid’s candle', color: '#ffc46b' },
    lore: 'Brigid’s festival, halfway from winter to spring. Candles are lit, the first snowdrops push through, and the ewes give milk.',
    quest: 'Light Brigid’s candles to coax the spring out of the frozen ground.',
    readings: ['Brigid’s flame is lit: a small spark of inspiration wants your attention.', 'Under the snow, something is already growing. Tend it.'],
  },
  {
    id: 'ostara', name: 'Ostara', month: 3, day: 20, lead: 14, tail: 5, icon: '🥚',
    arcana: { n: '0', name: 'The Fool', meaning: 'A first step out into the spring.' },
    overlay: { type: 'leaves', n: 34, colors: ['#ffd1e8', '#ffffff', '#ffe58a', '#c8f5d8'], slow: true },
    token: { glyph: '🥚', name: 'painted eggs', one: 'painted egg', color: '#ffe58a' },
    lore: 'The spring equinox: day and night stand in balance, and new life bursts out everywhere. Hares run and eggs are painted bright.',
    quest: 'Find the painted eggs the hares have hidden among the stars.',
    readings: ['Day and night are balanced: a perfect moment to begin something new.', 'Plant a seed of intention today and watch it bloom.'],
  },
  {
    id: 'beltane', name: 'Beltane', month: 5, day: 1, lead: 14, tail: 5, icon: '🔥',
    arcana: { n: 'VI', name: 'The Lovers', meaning: 'The maypole’s ribbons, woven together.' },
    overlay: { type: 'leaves', n: 34, colors: ['#ffffff', '#ffc2dc', '#ff8fc8'], slow: true },
    token: { glyph: '🌸', name: 'hawthorn blossoms', one: 'hawthorn blossom', color: '#ff9fcf' },
    lore: 'May Eve’s fire festival. Bonfires blaze, the maypole is danced, hawthorn flowers, and the faerie folk come close.',
    quest: 'Gather hawthorn blossoms before the faeries steal them away.',
    readings: ['The Beltane fires burn bright: follow what makes your heart race.', 'The faerie folk are close tonight. Leave them a kindness.'],
  },
  {
    id: 'litha', name: 'Litha', month: 6, day: 21, lead: 14, tail: 5, icon: '🌻',
    arcana: { n: 'XIX', name: 'The Sun', meaning: 'The sun at the height of its power.' },
    overlay: { type: 'fireflies', n: 32 },
    token: { glyph: '🌻', name: 'sunflowers', one: 'sunflower', color: '#ffcf4d' },
    lore: 'Midsummer: the summer solstice, the longest day. The sun stands at its height and the evening is full of fireflies.',
    quest: 'Gather sunflowers while the sun stands still at its peak.',
    readings: ['The sun is at its height, and so is your power. Use it.', 'Midsummer magic is loose: say yes to the unexpected.'],
  },
  {
    id: 'lughnasadh', name: 'Lughnasadh', month: 8, day: 1, lead: 14, tail: 5, icon: '🌾',
    arcana: { n: 'I', name: 'The Magician', meaning: 'Lugh of the many skills.' },
    overlay: { type: 'leaves', n: 30, colors: ['#ffd56b', '#e8b04a', '#fff0b0'], slow: true },
    token: { glyph: '🌾', name: 'golden sheaves', one: 'golden sheaf', color: '#ffcc5c' },
    lore: 'Lammas, the first harvest, named for the god Lugh. The first grain is cut and baked into bread, and games are played.',
    quest: 'Bring in the golden sheaves of the first harvest.',
    readings: ['The first harvest is in: count what you have already grown.', 'Lugh favours the skilful. Today, practice pays.'],
  },
  {
    id: 'mabon', name: 'Mabon', month: 9, day: 22, lead: 14, tail: 5, icon: '🍎',
    arcana: { n: 'XI', name: 'Justice', meaning: 'The scales of the equinox, level again.' },
    overlay: { type: 'leaves', n: 36, colors: ['#ff8a3d', '#e2552e', '#ffc04d', '#b8642e'] },
    token: { glyph: '🍎', name: 'harvest apples', one: 'harvest apple', color: '#ff6b5a' },
    lore: 'The autumn equinox, the second harvest. Day and night are equal again; apples are gathered and thanks are given.',
    quest: 'Gather the harvest apples before the leaves have all fallen.',
    readings: ['Balance returns: give thanks for one thing, and let one thing go.', 'Cut an apple across and find a star inside. Small wonders are everywhere.'],
  },
  {
    id: 'samhain', name: 'Samhain', month: 10, day: 31, lead: 14, tail: 5, icon: '🎃',
    arcana: { n: 'XIII', name: 'Death', meaning: 'An ending that opens a door.' },
    overlay: { type: 'leaves', n: 30, colors: ['#ff8a1f', '#7a3cff', '#3a2a30', '#ffb347'] },
    token: { glyph: '🍪', name: 'soul cakes', one: 'soul cake', color: '#e8b86b' },
    lore: 'Summer’s end and the witches’ new year. The veil between worlds is at its thinnest, and the ancestors are honoured with candles and soul cakes.',
    quest: 'Bake soul cakes for the spirits who cross the thin veil.',
    readings: ['The veil is thin: the answer you seek may come in a dream.', 'Honour those who came before you. Their luck travels with you.'],
  },
];

// The festival track: collectibles needed for each reward. The last one keeps
// the festival theme for good. Tuned with a model of players across a 20-day
// festival: about 5 wins on most days earns the theme in under two weeks;
// a few wins now and then reaches half the track and leaves the theme a stretch.
// A step that pays a powerup pays just the one.
const FESTIVAL_TRACK = [
  { at: 20, reward: { stardust: 25 } },
  { at: 50, reward: { powerups: { prism: 1 } } },
  { at: 85, reward: { stardust: 50 } },
  { at: 125, reward: { powerups: { bomb: 1 } } },
  { at: 170, reward: { stardust: 75, powerups: { prism: 1 } } },
  { at: 220, reward: { powerups: { crystal: 1 } } },
  { at: 275, reward: { stardust: 100 } },
  { at: 340, reward: { powerups: { comet: 1 } } },
  { at: 415, reward: { stardust: 125, powerups: { bomb: 1 } } },
  { at: 500, reward: { stardust: 150, theme: true } },
];

// How festival collectibles are earned (see Seasons.tokenCount and Store).
const FESTIVAL_RULES = {
  BLESS_PER_DAY: 3, // blessed wins a day: their collectibles count double
  BLESS_CAP: 6, // unused blessings are saved, up to this many
  GREAT_CHANCE: 1 / 3, // a level hides a great collectible (Full Moon levels always do)
  GREAT_VALUE: 5, // what a great one is worth
  GIFT_EVERY: 50, // after the track, a gift for each this many more
};

// Traditional names for each month's full moon.
const MOON_NAMES = ['Wolf', 'Snow', 'Worm', 'Pink', 'Flower', 'Strawberry', 'Buck', 'Sturgeon', 'Harvest', 'Hunter’s', 'Beaver', 'Cold'];

// The day each sun sign begins: [sign id, month, day].
const SUN_SIGNS = [
  ['capricorn', 1, 1], ['aquarius', 1, 20], ['pisces', 2, 19], ['aries', 3, 21], ['taurus', 4, 20], ['gemini', 5, 21],
  ['cancer', 6, 21], ['leo', 7, 23], ['virgo', 8, 23], ['libra', 9, 23], ['scorpio', 10, 23], ['sagittarius', 11, 22], ['capricorn', 12, 22],
];

const SYNODIC_MONTH = 29.530588853; // days from new moon to new moon
const NEW_MOON_REF = Date.UTC(2000, 0, 6, 18, 14); // a known new moon

const Seasons = {
  // Now, or noon on the day in the address's ?date=YYYY-MM-DD, to preview a festival.
  now() {
    const q = typeof location !== 'undefined' && location.search ? new URLSearchParams(location.search).get('date') : null;
    const m = q && /^(\d{4})-(\d{2})-(\d{2})$/.exec(q);
    return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : new Date();
  },

  // A festival's window in `year` (the year of the sabbat itself).
  window(f, year) {
    const date = new Date(year, f.month - 1, f.day);
    const start = new Date(year, f.month - 1, f.day - f.lead);
    const end = new Date(year, f.month - 1, f.day + f.tail + 1); // midnight after the last day
    return { ...f, key: `${f.id}-${year}`, date, start, end };
  },

  // The festival running on `now`, with daysLeft, or null.
  current(now = this.now()) {
    const y = now.getFullYear();
    for (const year of [y - 1, y, y + 1]) {
      for (const f of FESTIVALS) {
        const w = this.window(f, year);
        if (now >= w.start && now < w.end) return { ...w, daysLeft: Math.ceil((w.end - now) / DAY_MS) };
      }
    }
    return null;
  },

  // The next festival to begin after `now`, with daysUntil.
  next(now = this.now()) {
    const y = now.getFullYear();
    const all = [y, y + 1].flatMap(year => FESTIVALS.map(f => this.window(f, year))).filter(w => w.start > now);
    const w = all.reduce((a, b) => (b.start < a.start ? b : a));
    return { ...w, daysUntil: Math.ceil((w.start - now) / DAY_MS) };
  },

  byId: id => FESTIVALS.find(f => f.id === id),

  // This year's window for festival `f`, or next year's once it has passed.
  upcoming(f, now = this.now()) {
    const w = this.window(f, now.getFullYear());
    return w.end > now ? w : this.window(f, now.getFullYear() + 1);
  },

  // Collectibles hidden in a level: more in longer levels (by its casts), so
  // every minute played earns about the same, and two more on a Full Moon.
  tokenCount(shots, boss = false) {
    return Math.min(8, Math.max(3, Math.round(2 + shots / 12))) + (boss ? 2 : 0);
  },

  // The reward for the nth gift (1, 2, 3…) once the track is complete:
  // stardust and power-ups by turns.
  gift(n) {
    const ids = ['prism', 'bomb', 'crystal', 'comet'];
    return n % 2 ? { stardust: 40 } : { powerups: { [ids[(n / 2 - 1) % ids.length]]: 1 } };
  },

  // 0 = new moon, 0.5 = full moon (mean lunation: right to within a day).
  moonPhase(now = this.now()) {
    const days = (now.getTime() - NEW_MOON_REF) / DAY_MS;
    return (((days / SYNODIC_MONTH) % 1) + 1) % 1;
  },

  // Which lunation (new moon to new moon) `now` falls in, counted from NEW_MOON_REF.
  lunation(now = this.now()) {
    return Math.floor((now.getTime() - NEW_MOON_REF) / DAY_MS / SYNODIC_MONTH);
  },

  // A full-moon esbat: the day either side of the full moon.
  esbat(now = this.now()) {
    if (Math.abs(this.moonPhase(now) - 0.5) > 1 / SYNODIC_MONTH) return null;
    return { name: `${MOON_NAMES[now.getMonth()]} Moon` };
  },

  sunSign(now = this.now()) {
    const md = (now.getMonth() + 1) * 100 + now.getDate();
    let id = 'capricorn';
    for (const [sign, m, d] of SUN_SIGNS) if (md >= m * 100 + d) id = sign;
    return id;
  },

  // Stardust bonuses from the sky today, for a player of sign `signId`. Each
  // adds half the level's stardust again.
  skyBonuses(signId, now = this.now()) {
    const out = [];
    const esbat = this.esbat(now);
    if (esbat) out.push({ icon: '🌕', label: `${esbat.name} bonus`, note: `The ${esbat.name} is full` });
    if (this.sunSign(now) === signId) out.push({ icon: '☀️', label: 'Your season bonus', note: 'It’s your sign’s season' });
    return out;
  },
};

if (typeof module !== 'undefined') module.exports = { Seasons, FESTIVALS, FESTIVAL_TRACK, FESTIVAL_RULES };
