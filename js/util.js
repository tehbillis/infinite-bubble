'use strict';
// Small shared helpers: seeded randomness, math, dates and DOM building.

// The device's "reduce motion" setting, read live so a change applies at once.
const REDUCED_MOTION = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

const U = {
  reducedMotion: () => !!REDUCED_MOTION?.matches,

  // Mulberry32: tiny, fast, seedable PRNG. Returns a function giving floats in [0, 1).
  rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },

  // FNV-1a string hash -> unsigned 32-bit int.
  hash(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  },

  clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
  lerp: (a, b, t) => a + (b - a) * t,
  randInt: (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1)),
  pick: (rng, arr) => arr[Math.floor(rng() * arr.length)],
  shuffle(rng, arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  },
  easeOutBack(t) {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  easeOutCubic: t => 1 - Math.pow(1 - t, 3),
  // Keep the items `keep` approves, in place: per-frame lists (particles,
  // pops, falls) are compacted without allocating a new array every frame.
  retain(arr, keep) {
    let n = 0;
    for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[n++] = arr[i];
    arr.length = n;
    return arr;
  },

  // Local calendar day, e.g. "2026-12-04" (used for daily rewards and horoscopes).
  todayKey(date = new Date()) {
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${m}-${d}`;
  },
  daysBetween(a, b) {
    const pa = new Date(a + 'T00:00:00'), pb = new Date(b + 'T00:00:00');
    return Math.round((pb - pa) / 86400000);
  },
  fmtClock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  },
  fmtNum: n => Math.round(n).toLocaleString(),
  roman(n) {
    const map = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let out = '';
    for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
    return out;
  },

  $: id => document.getElementById(id),

  // el('button', {class: 'btn', onclick: fn, text: 'Hi'}, [children])
  // Text (`text` and string children) has its emoji drawn as icons (js/icons.js);
  // `plain` sets text as it is, for glyphs such as sigils and theme orbs.
  el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value == null || value === false) continue;
      if (key === 'text') Icons.setText(node, String(value));
      else if (key === 'plain') node.textContent = value;
      else if (key === 'html') node.innerHTML = value;
      else if (key === 'style' && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
          if (k.startsWith('--')) node.style.setProperty(k, v); // custom properties
          else node.style[k] = v;
        }
      }
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of [].concat(children)) {
      if (child == null || child === false) continue;
      if (child instanceof Node) node.append(child);
      else node.append(...Icons.nodes(String(child)));
    }
    return node;
  },
};

// Shared constants.
const CONFIG = {
  MAX_LIVES: 10,
  LIFE_REGEN_MS: 5 * 60 * 1000,
  STORAGE_KEY: 'infiniteBubble.v1',
  PRICES: { comet: 60, bomb: 50, prism: 40, crystal: 30, moves: 30, lives: 120 },
  EXTRA_SHOTS: 5,
  START_GIFT: { stardust: 60, powerups: {} }, // powerups come with their introductions (js/lessons.js)
  METER_GOAL: 30, // orbs cleared to fill the Cosmic Meter
  // Lucky Streak: consecutive wins pre-charge the Cosmic Meter, by tier (0-3).
  STREAK_METER: [0, 0.25, 0.5, 0.99],
  STAR_CHEST: 15, // campaign stars that fill an Astral Chest
  FIRST_WIN_BONUS: 25, // stardust for the first win of each day
  HINTS_UNTIL: 30, // aiming hints switch themselves off once past this level
};

if (typeof module !== 'undefined') module.exports = { U, CONFIG };
