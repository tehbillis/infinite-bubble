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

// Star Chest: opens every CONFIG.STAR_CHEST campaign stars. Every third is a big one.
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

const TIPS = {
  aim: { title: 'Cast your first orb', text: 'Drag to aim, then let go to cast. Match 3 or more of the same orb to pop them!', at: n => n === 1 },
  swap: { title: 'Change your mind?', text: 'Tap the little orb beside the launcher to swap it with the one you are holding.', at: n => n === 2 },
  rescue: { title: 'Free the familiars', text: 'Familiars are trapped in the sky. Pop the orbs holding them up so they fall free!', at: (n, l) => l.objective === 'rescue' },
  reveal: { title: 'The sky goes on…', text: 'This sky is taller than it looks. Clear the lower orbs to reveal what is hiding above.', at: (n, l) => l.layout === 'reveal' },
  stones: { title: 'Tombstones', text: 'Tombstones can’t be matched. Knock out the orbs above them and they’ll drop.', at: (n, l) => l.board.count(o => o.kind === 'stone') > 0 },
  descend: { title: 'The veil descends', text: 'Every few casts the whole sky creeps closer. Don’t let it reach the dotted line!', at: (n, l) => l.descendEvery > 0 },
  crystal: { title: 'Crystal orbs', text: 'An icy shell stops the orb inside from matching. Land a cast right beside it to crack the shell; some take two hits.', at: (n, l) => l.board.count(o => o.crystal) > 0 },
  locks: { title: 'Thorn-locked orbs', text: 'Thorns stop an orb from matching. Pop orbs right next to it to break the thorns, or drop it.', at: (n, l) => l.board.count(o => o.lock) > 0 },
  veil: { title: 'Veiled orbs', text: 'Mist hides these orbs’ colours. Pop something right next to one to lift its veil.', at: (n, l) => l.board.count(o => o.veil) > 0 },
  timer: { title: 'Hourglass orbs', text: 'Pop or drop an hourglass orb before its sand runs out for +3 casts. Wait too long and it turns to stone!', at: (n, l) => l.board.count(o => o.timer) > 0 },
  hex: { title: 'Hex orbs', text: 'Orbs with a watching eye are cursed. Land beside one without popping anything and your next orb changes colour.', at: (n, l) => l.board.count(o => o.hex) > 0 },
  cauldron: { title: 'Cauldrons', text: 'Each pop beside a cauldron fills it. After three, it boils over and gives you a free Prism Orb.', at: (n, l) => l.board.count(o => o.kind === 'cauldron') > 0 },
  mirror: { title: 'Lunar mirrors', text: 'Your casts glance off silver mirrors. Use them to reach orbs you can’t hit directly. The aim guide shows the bounce.', at: (n, l) => l.board.count(o => o.kind === 'mirror') > 0 },
  shade: { title: 'Nightshade', text: 'Nightshade creeps into a neighbouring orb every few casts. Pop orbs right next to it to make it wither.', at: (n, l) => l.board.count(o => o.kind === 'shade') > 0 },
  wander: { title: 'Wandering orbs', text: 'Orbs with bat wings hop to a new spot after every cast. Aim where they’ll be, not where they were!', at: (n, l) => l.board.count(o => o.wander) > 0 },
  eclipse: { title: 'Eclipse', text: 'Every few casts the sky goes dark and your aim guide shrinks. Pop or drop the glowing sun orb to bring the light back.', at: (n, l) => l.eclipseEvery > 0 },
  shift: { title: 'Shifting orbs', text: 'Orbs with a rainbow halo change colour after every cast. Time your shot, or drop them.', at: (n, l) => l.board.count(o => o.shift) > 0 },
  meter: { title: 'Cosmic Meter', text: 'Every orb you clear fills the glowing arc around the launcher. Fill it for a free powerup!', at: n => n === 4 },
  powerups: { title: 'Powerups', text: 'Tap a powerup below to load it. Powerups don’t use up a cast. Tap the little orb beside the launcher to bank a powerup for later.', at: n => n === 5 },
  skill: { title: 'Skill shots', text: 'Line a shot up dead centre between two touching orbs and it slips through to the gap behind them, for bonus points.', at: n => n === 8 },
};

// Daily Moon Tasks: three a day, picked per player and date.
const QUESTS = [
  { id: 'pop', icon: '🫧', text: n => `Pop or drop ${n} orbs`, goals: [120, 180, 260], stat: 'orbs' },
  { id: 'free', icon: '🐾', text: n => `Free ${n} familiars`, goals: [4, 8, 12], stat: 'freed' },
  { id: 'win', icon: '🏆', text: n => `Win ${n} levels`, goals: [2, 3, 4], stat: 'wins' },
  { id: 'combo', icon: '🔥', text: n => `Reach a ×${n} combo`, goals: [3, 4, 5], stat: 'combo', max: true },
  { id: 'drop', icon: '🌠', text: n => `Drop ${n} orbs in one cast`, goals: [8, 12, 18], stat: 'bigDrop', max: true },
  { id: 'stars', icon: '⭐', text: n => `Earn ${n} stars`, goals: [4, 6, 9], stat: 'stars' },
  { id: 'power', icon: '🧪', text: n => `Use ${n} powerup${n === 1 ? '' : 's'}`, goals: [1, 2, 3], stat: 'powerups' },
  { id: 'gold', icon: '✨', text: n => `Pop ${n} golden orbs`, goals: [2, 4, 6], stat: 'golden' },
];
const QUEST_REWARDS = [20, 30, 45];
