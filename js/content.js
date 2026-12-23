'use strict';
// Flavour text: daily horoscopes, tarot fortunes and tutorial tips.

const Horoscope = {
  openers: [
    'The moon is whispering your name tonight.',
    'Venus is feeling generous with you today.',
    'Mercury has stopped sulking, finally.',
    'A friendly ghost is rooting for you.',
    'The stars rearranged themselves just for you.',
    'Saturn says: you have earned a little treat.',
    'Something sparkly is heading your way.',
    'Your aura is glowing a gorgeous shade of violet.',
    'The cards keep turning up in your favour.',
    'Jupiter is in a very good mood about you.',
    'The veil is thin today: trust your hunches.',
    'A black cat crossed your path, and it was lucky.',
  ],
  middles: {
    Fire: ['Your spark lights up every room.', 'Bold moves pay off big.', 'Let your fearless side lead.'],
    Earth: ['Slow and steady fills the cauldron.', 'Your patience is pure magic.', 'Ground yourself, then go big.'],
    Air: ['A clever idea arrives out of nowhere.', 'Curiosity opens a secret door.', 'Your words carry a spell today.'],
    Water: ['Your intuition is razor sharp.', 'Follow the feeling, not the map.', 'Deep waters hide shiny treasure.'],
  },
  closers: [
    'Aim for the clusters near the bottom.',
    'Bank-shots off the walls will serve you well.',
    'Drop the big ones and watch them tumble.',
    'Save a Moon Bomb for a rainy day.',
    'A Prism Orb could change everything.',
    'Free a familiar before sundown.',
    'Chase a combo of three or more.',
    'Treat yourself to just one more level.',
  ],

  forDay(sign, day = U.todayKey()) {
    const rng = U.rng(U.hash(`${sign.id}|${day}`));
    const luckyColors = ['amethyst', 'moonstone silver', 'ruby red', 'midnight blue', 'pumpkin orange', 'emerald', 'rose quartz', 'gold'];
    return {
      text: `${U.pick(rng, this.openers)} ${U.pick(rng, this.middles[sign.element])} ${U.pick(rng, this.closers)}`,
      lucky: U.pick(rng, luckyColors),
      number: U.randInt(rng, 1, 99),
      mood: U.pick(rng, ['Mystical', 'Radiant', 'Playful', 'Fierce', 'Dreamy', 'Lucky', 'Spooky']),
    };
  },
};

const TAROT = [
  { name: 'The Star', glyph: '★', meaning: 'Hope and a little extra sparkle.' },
  { name: 'The Moon', glyph: '☾', meaning: 'Trust the path you cannot see yet.' },
  { name: 'The Sun', glyph: '☀', meaning: 'Warmth, joy and a winning streak.' },
  { name: 'The Magician', glyph: '✦', meaning: 'Everything you need is already in your hand.' },
  { name: 'Wheel of Fortune', glyph: '☸', meaning: 'Luck is turning your way.' },
  { name: 'The High Priestess', glyph: '☽', meaning: 'Your intuition knows the answer.' },
  { name: 'The Empress', glyph: '♀', meaning: 'Abundance blooms around you.' },
  { name: 'Death', glyph: '☠', meaning: 'Not an ending: a spooky-good transformation.' },
  { name: 'The Lovers', glyph: '♥', meaning: 'Harmony, and orbs that match perfectly.' },
  { name: 'The World', glyph: '◯', meaning: 'A cycle completes. Celebrate it.' },
];

// Daily fortune reward: grows with the login streak (resets if a day is missed).
function fortuneReward(streak, rng = Math.random) {
  const day = Math.min(7, streak);
  const stardust = 15 + day * 10;
  const ids = ['prism', 'crystal', 'bomb', 'comet'];
  const powerups = {};
  const n = day >= 7 ? 3 : day >= 4 ? 2 : day >= 2 ? 1 : 0;
  for (let i = 0; i < n; i++) {
    const id = ids[Math.floor(rng() * (day >= 5 ? 4 : 3))];
    powerups[id] = (powerups[id] || 0) + 1;
  }
  const lives = day >= 3 ? 1 : 0;
  return { stardust, powerups, lives };
}

// Astral Chest: opens every CONFIG.STAR_CHEST campaign stars. Every third is a big one.
function starChestReward(nth, rng = Math.random) {
  const big = nth % 3 === 0;
  const ids = ['prism', 'crystal', 'bomb', 'comet'];
  const powerups = {};
  for (let i = 0; i < (big ? 3 : 2); i++) {
    const id = ids[Math.floor(rng() * ids.length)];
    powerups[id] = (powerups[id] || 0) + 1;
  }
  return { stardust: big ? 80 : 40, powerups, lives: big ? 2 : 0, big };
}

// Daily Moon Tasks: three a day, picked per player and date. open(p): only
// offered once the player can do it.
const QUESTS = [
  { id: 'pop', icon: '🫧', text: n => `Pop or drop ${n} orbs`, goals: [120, 180, 260], stat: 'orbs' },
  { id: 'free', icon: '🐾', text: n => `Free ${n} familiars`, goals: [4, 8, 12], stat: 'freed', open: p => (p.unlocked || 1) >= INTRO.rescue },
  { id: 'win', icon: '🏆', text: n => `Win ${n} levels`, goals: [2, 3, 4], stat: 'wins' },
  { id: 'combo', icon: '🔥', text: n => `Reach a ×${n} combo`, goals: [3, 4, 5], stat: 'combo', max: true },
  { id: 'drop', icon: '🌠', text: n => `Drop ${n} orbs in one cast`, goals: [8, 12, 18], stat: 'bigDrop', max: true },
  { id: 'stars', icon: '⭐', text: n => `Earn ${n} stars`, goals: [4, 6, 9], stat: 'stars' },
  { id: 'power', icon: '🧪', text: n => `Use ${n} powerup${n === 1 ? '' : 's'}`, goals: [1, 2, 3], stat: 'powerups', open: p => Store.openPowerups(p).length > 0 },
  { id: 'gold', icon: '✨', text: n => `Pop ${n} golden orbs`, goals: [2, 4, 6], stat: 'golden' },
];
const QUEST_REWARDS = [20, 30, 45];
