'use strict';
// Visual themes. Each one restyles the UI (CSS variables), the animated sky,
// the orbs and the words of praise. Orbs differ by colour *and* symbol so the
// game stays playable for colour-blind players.
//
// The interface is a dark tarot deck, and each theme prints its own: ui.card
// and ui.card2 are the card stock, ui.foil the metal of its rules, frames and
// buttons, and ui.seal the colour of badges and things ready to tap. text and
// muted are the silver lettering. The other ui colours tint the sky and the
// game's canvas.

const TEXT = '︎'; // force text (not emoji) presentation for symbols

const THEMES = {
  zodiac: {
    id: 'zodiac',
    name: 'Midnight Zodiac',
    tagline: 'Gold-flecked planets on an indigo sky',
    ui: { bg: '#090620', panel: '#19103c', panel2: '#2e1a62', accent: '#f7c86a', accent2: '#b58cff', text: '#ddd8ea', muted: '#9b91b3', danger: '#ff5f7e', card: '#140f1c', card2: '#201829', foil: '#d2a64a', seal: '#b42a40' },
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
    spirit: { icon: 'owl', name: 'owls', fill: '#d9ccff' },
    praise: ['Stellar!', 'Cosmic!', 'Celestial!', 'Written in the Stars!'],
  },

  haunted: {
    id: 'haunted',
    name: 'Haunted Hollow',
    tagline: 'Pumpkins, potions and a full moon',
    ui: { bg: '#07100c', panel: '#0f1c16', panel2: '#241736', accent: '#ff9a2e', accent2: '#8ef06a', text: '#dde6d8', muted: '#93a796', danger: '#ff4d4d', card: '#0d1510', card2: '#17221b', foil: '#c8843c', seal: '#3b7d2e' },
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
    spirit: { icon: 'cat', name: 'black cats', fill: '#e6f7d8' },
    praise: ['Spooky!', 'Wicked!', 'Ghastly!', 'Hauntingly Good!'],
  },

  tarot: {
    id: 'tarot',
    name: 'Crystal Tarot',
    tagline: 'Soft pastels, crystals and card suits',
    ui: { bg: '#1b1030', panel: '#341e52', panel2: '#542e6b', accent: '#ffc6e0', accent2: '#8ee8e0', text: '#eee0ea', muted: '#ad98b5', danger: '#ff6b8b', card: '#170f20', card2: '#25182f', foil: '#d9a29c', seal: '#1d7f7b' },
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
    spirit: { icon: 'butterfly', name: 'butterflies', fill: '#fff0fa' },
    praise: ['Lovely!', 'Divine!', 'Enchanting!', 'Pure Magic!'],
  },

  bloodmoon: {
    id: 'bloodmoon',
    lid: '#714f2b', // hex orbs' eyelids: the usual seal-tinted ones are lost in this sky (Eye.lidOf)
    name: 'Blood Moon',
    tagline: 'A crimson eclipse over the outer planets',
    ui: { bg: '#12030a', panel: '#280713', panel2: '#490d1f', accent: '#ff4060', accent2: '#ffb347', text: '#ecdcdc', muted: '#b0939a', danger: '#ff3355', card: '#150a0d', card2: '#241116', foil: '#cf9a45', seal: '#a3192f' },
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
    spirit: { icon: 'bat', name: 'bats', fill: '#ffd9dd' },
    praise: ['Fierce!', 'Bloodcurdling!', 'Eclipsed!', 'Legendary!'],
  },
};

// Festival themes: open to everyone while their festival runs (js/seasons.js),
// and kept for good by finishing that festival's track. `ambientColors` tint
// the 'leaves' ambient.
const FESTIVAL_THEMES = {
  yule: {
    id: 'yule', festival: 'yule',
    name: 'Yule Night',
    tagline: 'Snow, evergreens and the returning sun',
    ui: { bg: '#04121a', panel: '#092129', panel2: '#103439', accent: '#ffd166', accent2: '#7fe0b0', text: '#e3eef2', muted: '#93adb6', danger: '#ff4d6d', card: '#08141a', card2: '#11212a', foil: '#b9cad4', seal: '#a82638' },
    sky: ['#020a14', '#0a2433', '#1d4a52'],
    nebula: ['rgba(80, 255, 180, 0.16)', 'rgba(120, 180, 255, 0.12)', 'rgba(200, 120, 255, 0.10)'],
    ambient: 'snow',
    moon: { color: '#eef6ff', glow: 'rgba(180, 220, 255, 0.35)' },
    emoji: true,
    orbs: [
      { name: 'Wassail apple', fill: '#ff4d6d', glyph: '🍎' },
      { name: 'Clove orange', fill: '#ff9f1c', glyph: '🍊' },
      { name: 'Evergreen', fill: '#2fbf71', glyph: '🌲' },
      { name: 'Frost', fill: '#6fd3ff', glyph: '❄️' },
      { name: 'Stag', fill: '#a06bff', glyph: '🦌' },
      { name: 'Longest night', fill: '#e9e4ff', glyph: '🌙' },
      { name: 'Candle', fill: '#ffd447', glyph: '🕯️' },
    ],
    stone: { fill: '#5b4636', glyph: '🪵' },
    spirit: { icon: 'robin', name: 'robins', fill: '#e8f6ff' },
    praise: ['Merry!', 'Bright!', 'Sun-Blessed!', 'The Sun Returns!'],
  },

  imbolc: {
    id: 'imbolc', festival: 'imbolc',
    name: 'Brigid’s Flame',
    tagline: 'Candlelight, snowmelt and the first green shoots',
    ui: { bg: '#100c1c', panel: '#241b39', panel2: '#3e2b53', accent: '#ffc46b', accent2: '#a8e6a1', text: '#f0e8e2', muted: '#b4a6c2', danger: '#ff5f6d', card: '#120e1a', card2: '#1e1729', foil: '#deae66', seal: '#b5482c' },
    sky: ['#0c0a1e', '#2a2350', '#6a4a72'],
    nebula: ['rgba(255, 170, 90, 0.14)', 'rgba(170, 230, 160, 0.10)', 'rgba(200, 170, 255, 0.14)'],
    ambient: 'embers',
    moon: { color: '#fff4e0', glow: 'rgba(255, 210, 150, 0.32)' },
    emoji: true,
    orbs: [
      { name: 'Flame', fill: '#ff6b3d', glyph: '🔥' },
      { name: 'Straw', fill: '#e0b04a', glyph: '🌾' },
      { name: 'Shoot', fill: '#5fd36a', glyph: '🌱' },
      { name: 'Holy well', fill: '#58b8ff', glyph: '💧' },
      { name: 'Serpent', fill: '#a678ff', glyph: '🐍' },
      { name: 'Bloom', fill: '#ff8fc8', glyph: '🌷' },
      { name: 'Milk', fill: '#f2efe6', glyph: '🥛' },
    ],
    stone: { fill: '#5f6470', glyph: '🪨' },
    spirit: { icon: 'lamb', name: 'lambs', fill: '#fffaf0' },
    praise: ['Kindled!', 'Blessed!', 'Brigid Smiles!', 'The Flame Awakens!'],
  },

  ostara: {
    id: 'ostara', festival: 'ostara',
    name: 'Ostara Dawn',
    tagline: 'Pastel skies, blossoms and hidden eggs',
    ui: { bg: '#120f26', panel: '#29204d', panel2: '#49316b', accent: '#ffd1e8', accent2: '#a8f0c8', text: '#f1ecf8', muted: '#b9aed4', danger: '#ff6b8b', card: '#141128', card2: '#211c3a', foil: '#d8c4e6', seal: '#2e8a5e' },
    sky: ['#141033', '#3a3170', '#86609c'],
    nebula: ['rgba(255, 190, 230, 0.18)', 'rgba(170, 255, 210, 0.12)', 'rgba(255, 240, 170, 0.12)'],
    ambient: 'leaves', ambientColors: ['#ffd1e8', '#ffffff', '#ffe58a'],
    moon: { color: '#fff0f8', glow: 'rgba(255, 200, 235, 0.32)' },
    emoji: true,
    orbs: [
      { name: 'Tulip', fill: '#ff7aa8', glyph: '🌷' },
      { name: 'Chick', fill: '#ffa94d', glyph: '🐣' },
      { name: 'Daisy', fill: '#ffd447', glyph: '🌼' },
      { name: 'Herb', fill: '#5fd36a', glyph: '🌿' },
      { name: 'Rain', fill: '#58b8ff', glyph: '💧' },
      { name: 'Butterfly', fill: '#b896ff', glyph: '🦋' },
      { name: 'Blossom', fill: '#ffe0ef', glyph: '🌸' },
    ],
    stone: { fill: '#6d6380', glyph: '🪨' },
    spirit: { icon: 'hare', name: 'hares', fill: '#fff6fb' },
    praise: ['Blooming!', 'In Balance!', 'Fresh!', 'Spring Awakens!'],
  },

  beltane: {
    id: 'beltane', festival: 'beltane',
    lid: '#7a5133', // hex orbs' eyelids: the usual seal-tinted ones are lost in this sky (Eye.lidOf)
    name: 'Beltane Fire',
    tagline: 'Bonfires, hawthorn and faerie mischief',
    ui: { bg: '#14060e', panel: '#2f0d1f', panel2: '#51162d', accent: '#ffb35c', accent2: '#ff8fc8', text: '#f2e4e4', muted: '#c39aa9', danger: '#ff4d5a', card: '#170910', card2: '#26111b', foil: '#e0a050', seal: '#b8336a' },
    sky: ['#0e040c', '#3a0f2a', '#7a2a32'],
    nebula: ['rgba(255, 120, 60, 0.18)', 'rgba(255, 120, 200, 0.14)', 'rgba(255, 200, 80, 0.10)'],
    ambient: 'embers',
    moon: { color: '#ffe6d0', glow: 'rgba(255, 160, 110, 0.34)' },
    emoji: true,
    orbs: [
      { name: 'Bonfire', fill: '#ff5a3d', glyph: '🔥' },
      { name: 'Honey', fill: '#ffc23d', glyph: '🍯' },
      { name: 'Greenwood', fill: '#4fd36a', glyph: '🌿' },
      { name: 'May dew', fill: '#58b8ff', glyph: '💧' },
      { name: 'Ribbon', fill: '#b06bff', glyph: '🎀' },
      { name: 'Strawberry', fill: '#ff7fd1', glyph: '🍓' },
      { name: 'May moon', fill: '#efe6ff', glyph: '🌙' },
    ],
    stone: { fill: '#4a3038', glyph: '🪨' },
    spirit: { icon: 'faerie', name: 'faeries', fill: '#fff0f6' },
    praise: ['Fiery!', 'Wild!', 'Enchanted!', 'Beltane Blaze!'],
  },

  litha: {
    id: 'litha', festival: 'litha',
    lid: '#74623b', // hex orbs' eyelids: the usual seal-tinted ones are lost in this sky (Eye.lidOf)
    name: 'Midsummer Sun',
    tagline: 'The longest day and a sky of fireflies',
    ui: { bg: '#0a0c24', panel: '#151b45', panel2: '#342963', accent: '#ffcf4d', accent2: '#7fd8ff', text: '#eef0fa', muted: '#a8aed4', danger: '#ff5f5f', card: '#0c0f24', card2: '#161b38', foil: '#e6b83e', seal: '#2266a8' },
    sky: ['#0a0a2a', '#28307a', '#c8703a'],
    nebula: ['rgba(255, 200, 90, 0.16)', 'rgba(120, 200, 255, 0.12)', 'rgba(255, 130, 90, 0.12)'],
    ambient: 'fireflies',
    moon: { color: '#fff7d6', glow: 'rgba(255, 220, 140, 0.35)' },
    emoji: true,
    orbs: [
      { name: 'Sun', fill: '#ffb627', glyph: '☀️' },
      { name: 'Strawberry', fill: '#ff4d6d', glyph: '🍓' },
      { name: 'Oak', fill: '#3fc27a', glyph: '🌳' },
      { name: 'Sea', fill: '#3fa8ff', glyph: '🌊' },
      { name: 'Grapes', fill: '#a65cff', glyph: '🍇' },
      { name: 'Rose', fill: '#ff7fd1', glyph: '🌹' },
      { name: 'Shell', fill: '#ffe6cc', glyph: '🐚' },
    ],
    stone: { fill: '#5c5470', glyph: '🪨' },
    spirit: { icon: 'bee', name: 'bees', fill: '#fff8d6' },
    praise: ['Radiant!', 'Sun-Kissed!', 'Golden!', 'Midsummer Magic!'],
  },

  lughnasadh: {
    id: 'lughnasadh', festival: 'lughnasadh',
    name: 'Lammas Harvest',
    tagline: 'Golden fields, fresh bread and late summer dusk',
    ui: { bg: '#140c05', panel: '#2f1d0d', panel2: '#4c2f14', accent: '#ffcc5c', accent2: '#e8a060', text: '#ebe5dd', muted: '#b29f86', danger: '#ff5a4a', card: '#150e07', card2: '#23180d', foil: '#d9ad55', seal: '#a4442a' },
    sky: ['#100804', '#3a2210', '#9a5a1e'],
    nebula: ['rgba(255, 200, 90, 0.16)', 'rgba(255, 140, 60, 0.12)', 'rgba(200, 120, 255, 0.08)'],
    ambient: 'leaves', ambientColors: ['#ffd56b', '#e8b04a', '#fff0b0'],
    moon: { color: '#ffe9b8', glow: 'rgba(255, 200, 110, 0.35)' },
    emoji: true,
    orbs: [
      { name: 'Apple', fill: '#ff4d6d', glyph: '🍎' },
      { name: 'Bonfire', fill: '#ff7a2e', glyph: '🔥' },
      { name: 'Sun', fill: '#ffe066', glyph: '☀️' },
      { name: 'Leaf', fill: '#4fc487', glyph: '🍃' },
      { name: 'Bilberry', fill: '#5a8cff', glyph: '🫐' },
      { name: 'Grapes', fill: '#a65cff', glyph: '🍇' },
      { name: 'Bread', fill: '#d08a4a', glyph: '🍞' },
    ],
    stone: { fill: '#5a4a3a', glyph: '🪨' },
    spirit: { icon: 'fox', name: 'foxes', fill: '#fff1de' },
    praise: ['Bountiful!', 'Golden!', 'Well Reaped!', 'Lugh’s Blessing!'],
  },

  mabon: {
    id: 'mabon', festival: 'mabon',
    name: 'Mabon Twilight',
    tagline: 'Falling leaves and the second harvest',
    ui: { bg: '#0f0710', panel: '#28121f', panel2: '#421e28', accent: '#ffb057', accent2: '#c9a0ff', text: '#ecdde2', muted: '#b399a5', danger: '#ff4d5a', card: '#140a12', card2: '#22121d', foil: '#cf8e4e', seal: '#8e2346' },
    sky: ['#0d0614', '#2a1430', '#6e3236'],
    nebula: ['rgba(255, 140, 60, 0.16)', 'rgba(200, 120, 255, 0.12)', 'rgba(255, 80, 60, 0.10)'],
    ambient: 'leaves', ambientColors: ['#ff8a3d', '#e2552e', '#ffc04d', '#b8642e'],
    moon: { color: '#ffe0b8', glow: 'rgba(255, 170, 100, 0.35)' },
    emoji: true,
    orbs: [
      { name: 'Wine', fill: '#d6336c', glyph: '🍷' },
      { name: 'Leaf', fill: '#ff8a3d', glyph: '🍂' },
      { name: 'Candle', fill: '#ffd447', glyph: '🕯️' },
      { name: 'Sage', fill: '#6fd3a0', glyph: '🌿' },
      { name: 'Bilberry', fill: '#5a8cff', glyph: '🫐' },
      { name: 'Grapes', fill: '#a65cff', glyph: '🍇' },
      { name: 'Acorn', fill: '#c08a5a', glyph: '🌰' },
    ],
    stone: { fill: '#4e3a3a', glyph: '🪨' },
    spirit: { icon: 'hedgehog', name: 'hedgehogs', fill: '#fff0e4' },
    praise: ['Balanced!', 'Abundant!', 'Thankful!', 'Harvest Home!'],
  },

  samhain: {
    id: 'samhain', festival: 'samhain',
    name: 'Samhain Veil',
    tagline: 'Jack-o’-lanterns, ancestors and the thinning veil',
    ui: { bg: '#07040a', panel: '#170d1d', panel2: '#2d142b', accent: '#ff9a3c', accent2: '#b98cff', text: '#e8def0', muted: '#a898b8', danger: '#ff3b5c', card: '#100a14', card2: '#1c1222', foil: '#d58a3a', seal: '#6b3fb0' },
    sky: ['#040206', '#1a0a1f', '#44122a'],
    nebula: ['rgba(255, 130, 40, 0.14)', 'rgba(150, 80, 255, 0.16)', 'rgba(120, 255, 160, 0.06)'],
    ambient: 'fog',
    moon: { color: '#ffd9a0', glow: 'rgba(255, 150, 60, 0.34)' },
    emoji: true,
    orbs: [
      { name: 'Apple', fill: '#ff4d6d', glyph: '🍎' },
      { name: 'Jack-o’-lantern', fill: '#ff8a1f', glyph: '🎃' },
      { name: 'Key', fill: '#ffd447', glyph: '🗝️' },
      { name: 'Sage', fill: '#5fd36a', glyph: '🌿' },
      { name: 'Moon', fill: '#58b8ff', glyph: '🌙' },
      { name: 'Scrying', fill: '#9a63ff', glyph: '🔮' },
      { name: 'Bone', fill: '#e6e0d0', glyph: '💀' },
    ],
    stone: { fill: '#45404a', glyph: '🪦' },
    spirit: { icon: 'ghost', name: 'lost souls', fill: '#f2ecff' },
    praise: ['Eerie!', 'Veil-Thin!', 'Ancestral!', 'Blessed Samhain!'],
  },
};
Object.assign(THEMES, FESTIVAL_THEMES);

function getTheme(id) { return THEMES[id] || THEMES.zodiac; }

// The four-pointed foil star on card corners and the title plate, as a CSS
// image in the given colour.
const foilStar = color => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><path fill='${color}' d='M5 0l1.1 3.9L10 5 6.1 6.1 5 10 3.9 6.1 0 5l3.9-1.1z'/></svg>`)}")`;

// A theme's interface colours as CSS custom properties: for the page, or for
// one element that previews another theme (with the .palette class).
function themeVars(theme) {
  const vars = Object.fromEntries(Object.entries(theme.ui).map(([k, v]) => [`--${k}`, v]));
  vars['--star'] = foilStar(theme.ui.foil);
  return vars;
}

function applyThemeCss(theme) {
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(themeVars(theme))) root.setProperty(k, v);
  root.setProperty('--sky0', theme.sky[0]);
  root.setProperty('--sky1', theme.sky[1]);
  root.setProperty('--sky2', theme.sky[2]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.sky[0]);
  document.body.dataset.theme = theme.id;
}

if (typeof module !== 'undefined') module.exports = { THEMES, getTheme, themeVars };
