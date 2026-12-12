'use strict';
// The Grimoire: a book of sigils for long-term goals. Each sigil is
// transmuted through the stages of the alchemists' Great Work, from the
// basest metal to the noblest and beyond: Lead (Saturn, nigredo), Silver
// (the Moon, albedo), Gold (the Sun, citrinitas) and the Philosopher's Stone
// (rubedo, the red that ends the Work).
//
// Goals were tuned with the level bot (what a level yields) and a model of a
// regular player, about 25 wins a week: Lead comes in a first session, Silver
// in about three weeks, Gold in about three months and the Stone in about a
// year, one full turn of the Wheel. Feats (best combo, biggest drop…) are
// set by how rare they are in bot play instead, and the sky's sigils by the
// calendar: full moons, festivals, days in a row.

const SIGIL_TIERS = [
  { id: 'lead', name: 'Lead', glyph: '♄', stage: 'Nigredo, the blackening', reward: 10 },
  { id: 'silver', name: 'Silver', glyph: '☽', stage: 'Albedo, the whitening', reward: 25 },
  { id: 'gold', name: 'Gold', glyph: '☉', stage: 'Citrinitas, the yellowing', reward: 60 },
  { id: 'stone', name: 'Philosopher’s Stone', short: 'Stone', glyph: '✶', stage: 'Rubedo, the reddening', reward: 150 },
];

const fmt = n => n.toLocaleString('en-US');

// goals: one per tier. value(p): where the player is now. best: a record, not a total.
const SIGILS = [
  // The long work: totals that grow with every level.
  { id: 'familiars', group: 'work', glyph: '☽', name: 'Familiar’s Friend', lore: 'Every owl, cat and toad set free remembers you.', goals: [25, 250, 1000, 4000], text: n => `Free ${fmt(n)} familiars`, value: p => p.stats.spirits },
  { id: 'popped', group: 'work', glyph: '✦', name: 'Starbreaker', lore: 'Shatter the sky one orb at a time.', goals: [500, 5000, 25000, 100000], text: n => `Pop ${fmt(n)} orbs`, value: p => p.stats.popped },
  { id: 'dropped', group: 'work', glyph: '☄', name: 'Falling Stars', lore: 'Cut the thread and let them fall.', goals: [200, 2500, 10000, 50000], text: n => `Drop ${fmt(n)} orbs`, value: p => p.stats.dropped },
  { id: 'wins', group: 'work', glyph: '☉', name: 'The Sun’s Favour', lore: 'Victory, again and again, under every sky.', goals: [10, 100, 400, 1200], text: n => `Win ${fmt(n)} levels`, value: p => p.stats.wins },
  { id: 'stars', group: 'work', glyph: '★', name: 'Starlight', lore: 'Gather the stars of the Star Map.', goals: [25, 200, 750, 2500], text: n => `Earn ${fmt(n)} stars on the Star Map`, value: p => Store.totalStars(p) },
  { id: 'goldens', group: 'work', glyph: '❂', name: 'Gilded Hand', lore: 'Gold calls to gold.', goals: [20, 200, 1000, 3000], text: n => `Pop ${fmt(n)} golden orbs`, value: p => p.stats.goldens },
  // 12 signs; 108 = the 9 planets of Vedic astrology through the 12 signs.
  { id: 'zodiac', group: 'work', glyph: '✵', name: 'Walker of the Zodiac', lore: 'One Full Moon for each sign, then round again.', goals: [1, 12, 36, 108], text: n => (n === 1 ? 'Conquer a Full Moon level' : n === 12 ? 'Conquer 12 Full Moons: the whole zodiac' : `Conquer ${n} Full Moon levels`), value: p => Object.keys(p.levels).filter(n => Number(n) % 10 === 0).length },
  // Feats: records, set by how rare they are in a level.
  // A combo stops at ×5, so the chain counts its casts that clear something
  // (before v14 the combo was that count, so the old record still stands).
  { id: 'combo', group: 'feats', glyph: '♃', name: 'Jupiter’s Chain', lore: 'Jupiter grows what it touches: pop, and pop again.', goals: [5, 8, 12, 16], best: true, text: n => `Pop ${n} times in one combo`, value: p => Math.max(p.stats.bestChain || 0, p.stats.bestCombo || 0) },
  { id: 'bigdrop', group: 'feats', glyph: '♄', name: 'Saturn’s Weight', lore: 'Saturn rules gravity. Bring the sky down.', goals: [10, 25, 45, 60], best: true, text: n => `Drop ${n} orbs in one cast`, value: p => p.stats.bestDrop },
  { id: 'streak', group: 'feats', glyph: '♂', name: 'Mars Ascendant', lore: 'Mars never retreats.', goals: [3, 10, 25, 50], best: true, text: n => `Win ${n} levels in a row`, value: p => Math.max(p.stats.bestStreak, p.winStreak) },
  { id: 'nightmare', group: 'feats', glyph: '♆', name: 'Neptune’s Nightmares', lore: 'Neptune rules dreams, and the dark ones too.', goals: [1, 5, 20, 50], text: n => (n === 1 ? 'Win a Nightmare Star Forge level' : `Win ${n} Nightmare Star Forge levels`), value: p => p.stats.nightmare },
  // The sky's calendar: these come to those who return.
  { id: 'moonstruck', group: 'sky', glyph: '○', name: 'Moonstruck', lore: 'Thirteen full moons make a witch’s year.', goals: [1, 3, 6, 13], text: n => (n === 1 ? 'Win a level under a full moon' : `Win under ${n} different full moons`), value: p => p.stats.moons },
  { id: 'devotion', group: 'sky', glyph: '♁', name: 'Turning Earth', lore: 'The Earth turns, and you return.', goals: [3, 7, 30, 100], best: true, text: n => `Draw your fortune ${n} days in a row`, value: p => Math.max(p.stats.bestDaily, p.daily.streak) },
  { id: 'moontasks', group: 'sky', glyph: '◐', name: 'Lunar Diligence', lore: 'Small tasks, done each day, move the tides.', goals: [1, 7, 30, 100], text: n => (n === 1 ? 'Finish all three Moon Tasks in a day' : `Finish all three Moon Tasks on ${n} days`), value: p => p.stats.moonTasks },
  { id: 'wheel', group: 'sky', glyph: '☸', name: 'Wheel of the Year', lore: 'Keep a theme from every sabbat, and the Wheel is yours.', goals: [1, 2, 4, 8], text: n => (n === 1 ? 'Keep a festival theme' : n === 8 ? 'Keep all eight festival themes' : `Keep ${n} festival themes`), value: p => p.themesOwned.length },
  { id: 'harvest', group: 'sky', glyph: '♀', name: 'Venus’s Harvest', lore: 'Every festival leaves its gifts in the sky.', goals: [20, 500, 2000, 6000], text: n => `Gather ${fmt(n)} festival collectibles`, value: p => Object.values(p.festivals).reduce((s, f) => s + (f.tokens || 0), 0) },
];

const SIGIL_GROUPS = [
  { id: 'work', name: 'The Long Work', sub: 'Totals that grow with every level' },
  { id: 'feats', name: 'Feats', sub: 'Records set in a single level or run' },
  { id: 'sky', name: 'Moon & Wheel', sub: 'They come to those who return' },
];

const Grimoire = {
  // Tiers reached (0-4) by a value.
  tierOf(s, v) { return s.goals.filter(g => v >= g).length; },

  progress(p, s) {
    const value = s.value(p) || 0;
    const tier = this.tierOf(s, value);
    return { value, tier, goal: s.goals[tier] ?? null, from: tier ? s.goals[tier - 1] : 0 };
  },

  // Sigil tiers inscribed, out of all there are.
  count(p) {
    return { earned: SIGILS.reduce((n, s) => n + (p.sigils?.[s.id] || 0), 0), total: SIGILS.length * SIGIL_TIERS.length };
  },

  // The sigil nearest its next tier (the one worth a nudge), or null.
  nearest(p) {
    let best = null;
    for (const s of SIGILS) {
      const pr = this.progress(p, s);
      if (pr.goal === null) continue;
      const k = (pr.value - pr.from) / (pr.goal - pr.from);
      if (!best || k > best.k) best = { s, pr, k };
    }
    return best;
  },

  // Inscribe every tier now reached. Returns those new since the last check
  // ([{ sigil, tier }], tier 1-4), each tier once. The first check for a
  // player (p.sigils null) reports all they had already earned, with `first`.
  check(p) {
    p.stats.bestStreak = Math.max(p.stats.bestStreak, p.winStreak);
    p.stats.bestDaily = Math.max(p.stats.bestDaily, p.daily.streak);
    const first = !p.sigils;
    p.sigils ??= {};
    const out = [];
    for (const s of SIGILS) {
      const have = p.sigils[s.id] || 0, now = this.tierOf(s, s.value(p) || 0);
      for (let t = have + 1; t <= now; t++) out.push({ sigil: s, tier: t, first });
      if (now > have) p.sigils[s.id] = now;
    }
    Store.save();
    return out;
  },

  // Stardust for a list of new tiers.
  reward(list) { return list.reduce((n, x) => n + SIGIL_TIERS[x.tier - 1].reward, 0); },

  // A tier's stardust waits to be claimed on its sigil's page: p.sigilsOwed
  // holds the tiers not yet claimed, as "id:tier".
  owe(p, list) {
    p.sigilsOwed = [...new Set([...(p.sigilsOwed || []), ...list.map(x => `${x.sigil.id}:${x.tier}`)])];
    Store.save();
  },
  owes(p, id, tier) { return (p.sigilsOwed || []).includes(`${id}:${tier}`); },
  // The tiers still owed, as [{ sigil, tier }].
  owing(p) {
    return (p.sigilsOwed || []).map(k => { const [id, t] = k.split(':'); return { sigil: SIGILS.find(s => s.id === id), tier: Number(t) }; }).filter(x => x.sigil);
  },
  // Stardust still owed: on a list of new tiers, on one sigil (id), or on them all.
  owed(p, of = null) {
    const keys = (p.sigilsOwed || []).filter(k => !of || (Array.isArray(of) ? of.some(x => k === `${x.sigil.id}:${x.tier}`) : k.startsWith(`${of}:`)));
    return keys.reduce((n, k) => n + SIGIL_TIERS[Number(k.split(':')[1]) - 1].reward, 0);
  },
  // Claim one tier's stardust: how much (0 if it was not owed). The caller pays it.
  claim(p, id, tier) {
    if (!this.owes(p, id, tier)) return 0;
    p.sigilsOwed = p.sigilsOwed.filter(k => k !== `${id}:${tier}`);
    Store.save();
    return SIGIL_TIERS[tier - 1].reward;
  },
};

if (typeof module !== 'undefined') module.exports = { Grimoire, SIGILS, SIGIL_TIERS, SIGIL_GROUPS };
