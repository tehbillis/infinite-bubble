'use strict';
// Visual themes. Each one restyles the UI (CSS variables), the animated sky,
// the orbs and the words of praise. Orbs differ by colour *and* symbol so the
// game stays playable for colour-blind players.

const TEXT = '︎'; // force text (not emoji) presentation for symbols

const THEMES = {
  zodiac: {
    id: 'zodiac',
    name: 'Midnight Zodiac',
    tagline: 'Gold-flecked planets on an indigo sky',
    ui: { bg: '#090620', panel: 'rgba(28, 18, 66, 0.82)', panel2: 'rgba(52, 30, 110, 0.85)', accent: '#f7c86a', accent2: '#b58cff', text: '#f4eeff', muted: '#a99ad8', danger: '#ff5f7e' },
    sky: ['#04031a', '#160c43', '#3b1764'],
    nebula: ['rgba(140, 80, 255, 0.20)', 'rgba(255, 120, 200, 0.12)', 'rgba(80, 160, 255, 0.14)'],
    ambient: 'stars',
    moon: { color: '#fff2c4', glow: 'rgba(255, 220, 140, 0.35)' },
    emoji: false,
    orbs: [
      { name: 'Mars', fill: '#ff4f6d', glyph: '♂' + TEXT },
      { name: 'Sun', fill: '#ffb627', glyph: '☉' + TEXT },
      { name: 'Mercury', fill: '#3fe0a0', glyph: '☿' + TEXT },
      { name: 'Moon', fill: '#58b8ff', glyph: '☽' + TEXT },
      { name: 'Saturn', fill: '#9a63ff', glyph: '♄' + TEXT },
      { name: 'Venus', fill: '#ff7fd1', glyph: '♀' + TEXT },
      { name: 'Jupiter', fill: '#e8eefc', glyph: '♃' + TEXT },
    ],
    stone: { fill: '#575270', glyph: '✝' + TEXT },
    spirit: { glyph: '🦉', name: 'owls', fill: '#d9ccff' },
    praise: ['Stellar!', 'Cosmic!', 'Celestial!', 'Written in the Stars!'],
  },

  haunted: {
    id: 'haunted',
    name: 'Haunted Hollow',
    tagline: 'Pumpkins, potions and a full moon',
    ui: { bg: '#07100c', panel: 'rgba(16, 30, 24, 0.85)', panel2: 'rgba(40, 24, 60, 0.88)', accent: '#ff9a2e', accent2: '#8ef06a', text: '#f3f7ea', muted: '#9fb3a2', danger: '#ff4d4d' },
    sky: ['#020604', '#0c1f17', '#2b1840'],
    nebula: ['rgba(120, 255, 140, 0.10)', 'rgba(255, 140, 40, 0.10)', 'rgba(150, 80, 255, 0.14)'],
    ambient: 'fog',
    moon: { color: '#f6f0c8', glow: 'rgba(200, 255, 170, 0.28)' },
    emoji: true,
    orbs: [
      { name: 'Eye', fill: '#ff3b5c', glyph: '👁️' },
      { name: 'Pumpkin', fill: '#ff8a1f', glyph: '🎃' },
      { name: 'Potion', fill: '#5fdc4f', glyph: '🧪' },
      { name: 'Ghost', fill: '#6fd0ff', glyph: '👻' },
      { name: 'Bat', fill: '#8a4dff', glyph: '🦇' },
      { name: 'Mushroom', fill: '#ff6fc3', glyph: '🍄' },
      { name: 'Candle', fill: '#ffe066', glyph: '🕯️' },
    ],
    stone: { fill: '#4b5250', glyph: '🪦' },
    spirit: { glyph: '🐈‍⬛', name: 'black cats', fill: '#e6f7d8' },
    praise: ['Spooky!', 'Wicked!', 'Ghastly!', 'Hauntingly Good!'],
  },

  tarot: {
    id: 'tarot',
    name: 'Crystal Tarot',
    tagline: 'Soft pastels, crystals and card suits',
    ui: { bg: '#1b1030', panel: 'rgba(58, 34, 90, 0.80)', panel2: 'rgba(96, 52, 120, 0.82)', accent: '#ffc6e0', accent2: '#8ee8e0', text: '#fff6fb', muted: '#d2b8e2', danger: '#ff6b8b' },
    sky: ['#1a0f33', '#3c2160', '#7a3d7d'],
    nebula: ['rgba(255, 170, 220, 0.20)', 'rgba(150, 240, 230, 0.14)', 'rgba(200, 160, 255, 0.18)'],
    ambient: 'sparkles',
    moon: { color: '#ffe9f4', glow: 'rgba(255, 190, 230, 0.35)' },
    emoji: false,
    orbs: [
      { name: 'Hearts', fill: '#ff7aa8', glyph: '♥' + TEXT },
      { name: 'Sun', fill: '#ffb36b', glyph: '☀' + TEXT },
      { name: 'Star', fill: '#ffe066', glyph: '★' + TEXT },
      { name: 'Bloom', fill: '#6fe3b0', glyph: '❀' + TEXT },
      { name: 'Moon', fill: '#7cc4ff', glyph: '☾' + TEXT },
      { name: 'Spark', fill: '#b896ff', glyph: '✦' + TEXT },
      { name: 'Diamond', fill: '#4fd8de', glyph: '♦' + TEXT },
    ],
    stone: { fill: '#6d6380', glyph: '⚔' + TEXT },
    spirit: { glyph: '🦋', name: 'butterflies', fill: '#fff0fa' },
    praise: ['Lovely!', 'Divine!', 'Enchanting!', 'Pure Magic!'],
  },

  bloodmoon: {
    id: 'bloodmoon',
    name: 'Blood Moon',
    tagline: 'A crimson eclipse over the outer planets',
    ui: { bg: '#12030a', panel: 'rgba(44, 8, 20, 0.86)', panel2: 'rgba(80, 14, 34, 0.88)', accent: '#ff4060', accent2: '#ffb347', text: '#fff0f0', muted: '#d29aa6', danger: '#ff3355' },
    sky: ['#060004', '#2a0512', '#5a0e1e'],
    nebula: ['rgba(255, 40, 70, 0.18)', 'rgba(255, 140, 60, 0.10)', 'rgba(120, 20, 80, 0.20)'],
    ambient: 'embers',
    moon: { color: '#ff5a4a', glow: 'rgba(255, 60, 60, 0.4)' },
    emoji: false,
    orbs: [
      { name: 'Pluto', fill: '#ff2d4a', glyph: '♇' + TEXT },
      { name: 'Ember', fill: '#ff7b2e', glyph: '☄' + TEXT },
      { name: 'Gold', fill: '#f2c14e', glyph: '✶' + TEXT },
      { name: 'Neptune', fill: '#2fd1b5', glyph: '♆' + TEXT },
      { name: 'Uranus', fill: '#5a8cff', glyph: '♅' + TEXT },
      { name: 'Node', fill: '#b25cff', glyph: '☊' + TEXT },
      { name: 'Bone', fill: '#efe3cf', glyph: '☾' + TEXT },
    ],
    stone: { fill: '#3a2a30', glyph: '✠' + TEXT },
    spirit: { glyph: '🦇', name: 'bats', fill: '#ffd9dd' },
    praise: ['Fierce!', 'Bloodcurdling!', 'Eclipsed!', 'Legendary!'],
  },
};

function getTheme(id) { return THEMES[id] || THEMES.zodiac; }

function applyThemeCss(theme) {
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(theme.ui)) root.setProperty(`--${k}`, v);
  root.setProperty('--sky0', theme.sky[0]);
  root.setProperty('--sky1', theme.sky[1]);
  root.setProperty('--sky2', theme.sky[2]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.sky[0]);
  document.body.dataset.theme = theme.id;
}

if (typeof module !== 'undefined') module.exports = { THEMES, getTheme };
