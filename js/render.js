'use strict';
// Drawing helpers: cached orb sprites and the animated sky behind everything.

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';

// The still parts of special orbs and blockers, painted once into sprites
// rather than every frame (gradients and text are the costly canvas calls on
// phones). Board units, centred on 0,0, orb radius R. Game draws the moving
// parts (glints, swirls, brew, rings) live. `arg` follows ':' in the sprite
// key, e.g. 'timer:5u'.
const OVERLAYS = {
  veil(g, R) {
    const grad = g.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.1, 0, 0, R);
    grad.addColorStop(0, '#f2ecff');
    grad.addColorStop(0.6, '#9b92b8');
    grad.addColorStop(1, '#4b4466');
    g.fillStyle = grad;
    g.beginPath(); g.arc(0, 0, R * 0.95, 0, Math.PI * 2); g.fill();
  },
  veilMark(g, R) {
    g.fillStyle = 'rgba(60,40,100,0.85)';
    g.font = `900 ${R}px Nunito, system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('?', 0, R * 0.08);
  },
  // A silvered lunar disc with a crescent (the glint is drawn live).
  mirror(g, R) {
    const grad = g.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.1, 0, 0, R);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, '#c9d6ea');
    grad.addColorStop(1, '#5d6b8a');
    g.fillStyle = grad;
    g.beginPath(); g.arc(0, 0, R * 0.95, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#f4f8ff'; g.lineWidth = 2.2;
    g.stroke();
    g.fillStyle = 'rgba(40,50,90,0.55)';
    g.beginPath(); g.arc(R * 0.08, 0, R * 0.5, 0, Math.PI * 2); g.arc(R * 0.28, -R * 0.08, R * 0.44, 0, Math.PI * 2, true); g.fill('evenodd');
  },
  // Nightshade: a dark berry with leaves and a skull.
  shade(g, R) {
    const grad = g.createRadialGradient(-R * 0.3, -R * 0.3, R * 0.1, 0, 0, R);
    grad.addColorStop(0, '#b07cff');
    grad.addColorStop(0.55, '#4a1d8f');
    grad.addColorStop(1, '#14052e');
    g.fillStyle = grad;
    g.beginPath(); g.arc(0, 0, R * 0.92, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3fae5a';
    for (const a of [-2.2, -1.6, -1.0]) {
      g.save(); g.rotate(a + Math.PI / 2);
      g.beginPath(); g.ellipse(0, -R * 0.78, R * 0.16, R * 0.38, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath(); g.arc(-R * 0.3, -R * 0.25, R * 0.18, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e9d6ff';
    g.font = `700 ${R * 0.8}px Nunito, system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('☠︎', 0, R * 0.12);
  },
  // Cauldron: the iron pot under the brew, then its rim and fill count above it.
  cauldron(g, R) {
    g.fillStyle = '#1d1a26';
    g.beginPath(); g.arc(0, R * 0.1, R * 0.88, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#6c6680'; g.lineWidth = 2; g.stroke();
  },
  cauldronTop(g, R, charge) {
    g.fillStyle = '#2a2633';
    g.fillRect(-R * 0.95, -R * 0.6, R * 1.9, R * 0.28);
    g.fillStyle = '#ffffff';
    g.font = `800 ${R * 0.55}px Nunito, system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`${charge}/${CAULDRON_FULL}`, 0, R * 0.42);
  },
  // Bramble ring over a thorn-locked orb (each orb draws it at its own angle).
  thorns(g, R) {
    g.strokeStyle = '#2b4a1c';
    g.lineWidth = 4.5;
    g.beginPath(); g.arc(0, 0, R * 0.86, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#8fd16a';
    g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, R * 0.86, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#b7f08a';
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const cx = Math.cos(a) * R * 0.86, cy = Math.sin(a) * R * 0.86;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * R * 0.32, cy + Math.sin(a) * R * 0.32);
      g.lineTo(cx + Math.cos(a + 1.6) * R * 0.13, cy + Math.sin(a + 1.6) * R * 0.13);
      g.lineTo(cx + Math.cos(a - 1.6) * R * 0.13, cy + Math.sin(a - 1.6) * R * 0.13);
      g.fill();
    }
    // A cross-strand so it reads as locked, not just ringed.
    g.strokeStyle = 'rgba(43,74,28,0.85)';
    g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(-R * 0.6, -R * 0.6); g.quadraticCurveTo(0, -R * 0.1, R * 0.6, R * 0.6); g.stroke();
  },
  // Rainbow halo over a shifting orb (spun live).
  shift(g, R) {
    g.lineWidth = 3;
    const cols = ['#ff6b8b', '#ffd34d', '#7ef0a0', '#7ec8ff', '#d98cff'];
    for (let i = 0; i < 5; i++) {
      g.strokeStyle = cols[i];
      g.beginPath();
      g.arc(0, 0, R * 1.02, (i / 5) * Math.PI * 2, ((i + 0.7) / 5) * Math.PI * 2);
      g.stroke();
    }
  },
  // Festival collectible badge (arg: its emoji), at the orb's upper right.
  token(g, R, glyph) {
    g.fillStyle = 'rgba(25,10,45,0.85)';
    g.strokeStyle = 'rgba(255,240,200,0.9)';
    g.lineWidth = 1.5;
    g.beginPath(); g.arc(R * 0.58, -R * 0.58, R * 0.46, 0, Math.PI * 2); g.fill(); g.stroke();
    g.font = `${R * 0.56}px ${EMOJI_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(glyph, R * 0.58, -R * 0.54);
  },
  // A great collectible: a bigger badge with a glowing golden rim.
  tokenGreat(g, R, glyph) {
    const x = R * 0.6, y = -R * 0.6, r = R * 0.56;
    g.save();
    g.shadowColor = '#ffd34d';
    g.shadowBlur = 6;
    const grad = g.createRadialGradient(x, y, r * 0.2, x, y, r);
    grad.addColorStop(0, '#5a3600');
    grad.addColorStop(1, '#241200');
    g.fillStyle = grad;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.restore();
    g.strokeStyle = '#ffd34d';
    g.lineWidth = 3;
    g.beginPath(); g.arc(x, y, r - 1, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = '#fff6c8';
    g.lineWidth = 1;
    g.beginPath(); g.arc(x, y, r - 2.5, -2.6, -0.9); g.stroke();
    g.font = `${R * 0.66}px ${EMOJI_FONT}`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(glyph, x, y + R * 0.04);
  },
  // Hourglass badge: casts left (arg '5', or '2u' when urgent). The ring is live.
  timer(g, R, arg) {
    const urgent = arg.endsWith('u');
    g.fillStyle = 'rgba(25,10,45,0.85)';
    g.beginPath(); g.arc(R * 0.55, R * 0.55, R * 0.42, 0, Math.PI * 2); g.fill();
    g.fillStyle = urgent ? '#ff8a8a' : '#ffe9a0';
    g.font = `900 ${R * 0.55}px Nunito, system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(parseInt(arg, 10)), R * 0.55, R * 0.58);
    g.font = `${R * 0.5}px ${EMOJI_FONT}`;
    g.fillText('⏳', -R * 0.5, -R * 0.55);
  },
};

const Sprites = {
  cache: new Map(),
  themeId: null,
  px: 0,

  // Orb sprites are pre-rendered per theme and on-screen size for speed.
  reset(theme, radiusPx) {
    const px = Math.max(8, Math.round(radiusPx));
    if (this.themeId === theme.id && this.px === px) return;
    this.cache.clear();
    this.themeId = theme.id;
    this.px = px;
  },

  get(theme, key) {
    let s = this.cache.get(key);
    if (!s) { s = this.build(theme, key); this.cache.set(key, s); }
    return s;
  },

  orbKey(orb) {
    if (orb.kind === 'stone') return 'stone';
    if (orb.kind === 'spirit') return 'spirit';
    if (orb.kind === 'prism' || orb.kind === 'bomb' || orb.kind === 'comet') return orb.kind;
    return `c${orb.color}`;
  },

  build(theme, key) {
    const r = this.px;
    const pad = Math.ceil(r * 0.25);
    const size = (r + pad) * 2;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const cx = size / 2, cy = size / 2;

    const [name, arg] = key.split(':');
    if (OVERLAYS[name]) {
      g.translate(cx, cy);
      g.scale(r / GRID.R, r / GRID.R);
      OVERLAYS[name](g, GRID.R, arg);
      return { canvas: cv };
    }

    const shade = (hex, amt) => {
      const n = parseInt(hex.slice(1), 16);
      let rr = (n >> 16) & 255, gg = (n >> 8) & 255, bb = n & 255;
      const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
      rr = Math.round((t - rr) * p + rr); gg = Math.round((t - gg) * p + gg); bb = Math.round((t - bb) * p + bb);
      return `rgb(${rr},${gg},${bb})`;
    };

    const sphere = (fill, alpha = 1) => {
      g.save();
      g.globalAlpha = alpha;
      // Soft outer glow.
      g.shadowColor = fill;
      g.shadowBlur = r * 0.35;
      const grad = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
      grad.addColorStop(0, shade(fill, 0.55));
      grad.addColorStop(0.45, fill);
      grad.addColorStop(1, shade(fill, -0.45));
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, r * 0.97, 0, Math.PI * 2);
      g.fill();
      g.restore();
      // Rim light.
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = Math.max(1, r * 0.06);
      g.beginPath();
      g.arc(cx, cy, r * 0.9, Math.PI * 0.15, Math.PI * 0.85);
      g.stroke();
    };

    const gloss = () => {
      const hg = g.createLinearGradient(cx, cy - r, cx, cy - r * 0.2);
      hg.addColorStop(0, 'rgba(255,255,255,0.75)');
      hg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = hg;
      g.beginPath();
      g.ellipse(cx - r * 0.18, cy - r * 0.5, r * 0.5, r * 0.3, -0.35, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.arc(cx - r * 0.45, cy - r * 0.5, r * 0.09, 0, Math.PI * 2);
      g.fill();
    };

    const glyph = (text, color = 'rgba(255,255,255,0.95)', scale = 1, emoji = theme.emoji) => {
      g.save();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (emoji) {
        g.font = `${Math.round(r * 1.0 * scale)}px ${EMOJI_FONT}`;
        g.shadowColor = 'rgba(0,0,0,0.45)';
        g.shadowBlur = r * 0.15;
        g.fillText(text, cx, cy + r * 0.06);
      } else {
        g.font = `bold ${Math.round(r * 1.05 * scale)}px "Segoe UI Symbol","Noto Sans Symbols","Noto Sans Symbols 2","DejaVu Sans",serif`;
        g.shadowColor = 'rgba(0,0,0,0.5)';
        g.shadowBlur = r * 0.18;
        g.fillStyle = color;
        g.fillText(text, cx, cy + r * 0.04);
      }
      g.restore();
    };

    if (/^c\d+$/.test(key)) { // colour orbs: c0..c6 (not 'comet')
      const o = theme.orbs[Number(key.slice(1))];
      sphere(o.fill);
      glyph(o.glyph, o.fill === '#e8eefc' || o.fill === '#efe3cf' ? 'rgba(60,40,90,0.85)' : 'rgba(255,255,255,0.95)');
      gloss();
    } else if (key === 'stone') {
      sphere(theme.stone.fill);
      // Speckled granite.
      const rng = U.rng(7);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      for (let i = 0; i < 18; i++) {
        const a = rng() * Math.PI * 2, d = rng() * r * 0.8;
        g.beginPath();
        g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * 0.06, 0, Math.PI * 2);
        g.fill();
      }
      glyph(theme.stone.glyph, 'rgba(230,225,240,0.85)', 0.95);
      gloss();
    } else if (key === 'spirit') {
      const grad = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.7, theme.spirit.fill);
      grad.addColorStop(1, 'rgba(255,255,255,0.15)');
      g.shadowColor = '#fff';
      g.shadowBlur = r * 0.6;
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, r * 0.95, 0, Math.PI * 2);
      g.fill();
      g.shadowBlur = 0;
      glyph(theme.spirit.glyph, '#fff', 1.05, true);
      gloss();
    } else if (key === 'prism') {
      g.save();
      g.shadowColor = '#fff';
      g.shadowBlur = r * 0.5;
      const cg = g.createConicGradient ? g.createConicGradient(0, cx, cy) : null;
      if (cg) {
        ['#ff4f6d', '#ffb627', '#ffe066', '#3fe0a0', '#58b8ff', '#9a63ff', '#ff7fd1', '#ff4f6d'].forEach((c, i, a) => cg.addColorStop(i / (a.length - 1), c));
        g.fillStyle = cg;
      } else g.fillStyle = '#ff7fd1';
      g.beginPath();
      g.arc(cx, cy, r * 0.97, 0, Math.PI * 2);
      g.fill();
      g.restore();
      const wg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      wg.addColorStop(0, 'rgba(255,255,255,0.8)');
      wg.addColorStop(0.5, 'rgba(255,255,255,0.1)');
      wg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = wg;
      g.fill();
      glyph('✧︎', '#fff', 1.1, false);
      gloss();
    } else if (key === 'bomb') {
      sphere('#f3e7b5');
      g.fillStyle = 'rgba(150,130,90,0.35)';
      [[-0.3, -0.1, 0.18], [0.25, 0.25, 0.22], [0.1, -0.4, 0.12], [-0.2, 0.4, 0.1]].forEach(([dx, dy, rr]) => {
        g.beginPath();
        g.arc(cx + dx * r, cy + dy * r, rr * r, 0, Math.PI * 2);
        g.fill();
      });
      gloss();
      glyph('🌕', '#fff', 1, true);
    } else if (key === 'comet') {
      const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, '#fffbe6');
      grad.addColorStop(0.35, '#ffd34d');
      grad.addColorStop(0.75, '#ff6a2b');
      grad.addColorStop(1, 'rgba(255,60,40,0.2)');
      g.shadowColor = '#ff8a2b';
      g.shadowBlur = r * 0.8;
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();
    } else if (key === 'star') {
      // Gold sparkle ring overlay for bonus orbs.
      g.strokeStyle = '#ffe9a0';
      g.lineWidth = r * 0.12;
      g.shadowColor = '#ffd34d';
      g.shadowBlur = r * 0.4;
      g.beginPath();
      g.arc(cx, cy, r * 0.92, 0, Math.PI * 2);
      g.stroke();
    }
    return { canvas: cv };
  },
};

// ---------- The sky: full-screen animated background canvas ----------
// Ambient kinds that drift down from the top (the rest rise from the bottom).
const FALLING = new Set(['snow', 'leaves']);

const Sky = {
  canvas: null, ctx: null, w: 0, h: 0, dpr: 1,
  stars: [], motes: [], shooting: [],
  theme: null,
  t: 0,
  excitement: 0, // briefly brightens the sky after big combos

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.resize();
    // Phones fire resize in bursts (rotation, browser bars): rebuild at most
    // once per frame.
    let queued = 0;
    window.addEventListener('resize', () => {
      if (!queued) queued = requestAnimationFrame(() => { queued = 0; this.resize(); });
    });
  },

  setTheme(theme) { this.theme = theme; this.seed(); this.buildLayers(); },

  // A festival's effect over the sky, on top of the theme's own (null: none).
  festive: null,
  setFestive(overlay) {
    if (!overlay) { this.festive = null; return; }
    if (this.festive?.src === overlay) return;
    this.festive = { src: overlay, motes: Array.from({ length: overlay.n }, () => this.newMote(Math.random, true, overlay.type)) };
  },

  // Faint zodiac constellation drawn into the sky (null to hide).
  constellation: null,
  conT: 0,
  setConstellation(signId) {
    if (this.constellation === signId) return;
    this.constellation = signId;
    this.conT = 0;
  },

  drawConstellation(g, dt) {
    const c = this.constellation && CONSTELLATIONS[this.constellation];
    if (!c) return;
    this.conT += dt;
    const size = Math.min(this.w * 0.82, this.h * 0.42, 520);
    const ox = this.w / 2 - size / 2, oy = this.h * 0.32 - size / 2;
    const P = ([x, y]) => [ox + x * size, oy + y * size];
    const draw = U.clamp(this.conT / 2.2, 0, 1);
    const glow = 0.16 + this.excitement * 0.25;
    const total = c.lines.length;
    g.strokeStyle = this.theme.ui.accent;
    g.lineCap = 'round';
    // A wide faint stroke under a thin one fakes a glow without shadowBlur.
    for (const [width, alpha] of [[5, glow * 0.3], [1.4, glow]]) {
      g.lineWidth = width;
      g.globalAlpha = alpha;
      g.beginPath();
      c.lines.forEach(([a, b], i) => {
        const k = U.clamp(draw * total - i, 0, 1);
        if (k <= 0) return;
        const [x1, y1] = P(c.stars[a]), [x2, y2] = P(c.stars[b]);
        g.moveTo(x1, y1);
        g.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k);
      });
      g.stroke();
    }
    c.stars.forEach((st, i) => {
      const [x, y] = P(st);
      const tw = 0.55 + 0.45 * Math.sin(this.t * 2 + i * 1.3);
      const a = Math.min(1, draw * 2) * (0.35 + glow) * tw + 0.1;
      const r = (i % 3 === 0 ? 2.6 : 1.8) * (1 + this.excitement * 0.5);
      g.globalAlpha = a;
      g.drawImage(this.layers.glow, x - r * 4, y - r * 4, r * 8, r * 8);
    });
    g.globalAlpha = 1;
  },

  resize() {
    // The sky is all soft gradients, so it's drawn at 1x even on retina
    // screens: it looks the same and costs a quarter of the pixels.
    this.dpr = 1;
    if (window.innerWidth === this.w && window.innerHeight === this.h) return; // nothing changed
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.seed();
    this.buildLayers();
  },

  // Pre-render everything soft once; each frame just stamps these images.
  layers: {},
  buildLayers() {
    if (!this.theme || !this.w) return;
    const th = this.theme, w = this.w, h = this.h;
    const mk = (cw, ch) => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; return c; };
    const radial = (color, size = 128) => {
      const c = mk(size, size), g = c.getContext('2d');
      const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      return c;
    };
    // Sky gradient at quarter resolution: it's a smooth gradient, so it
    // upscales invisibly. Nebulae are composed onto it each frame (cheap at
    // this size) and the result is blitted to the screen once.
    const sw = Math.max(32, Math.ceil(w / 4)), sh = Math.max(32, Math.ceil(h / 4));
    const base = mk(sw, sh), g = base.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, sh);
    sky.addColorStop(0, th.sky[0]);
    sky.addColorStop(0.55, th.sky[1]);
    sky.addColorStop(1, th.sky[2]);
    g.fillStyle = sky;
    g.fillRect(0, 0, sw, sh);
    const mix = mk(sw, sh);
    // The moon stays crisp as its own sprite.
    const portrait = h > w;
    const mr = portrait ? Math.min(w, h) * 0.055 + 12 : Math.min(w, h) * 0.07 + 18;
    const ms = Math.ceil(mr * 8);
    const moon = mk(ms, ms), m = moon.getContext('2d');
    const mx = ms / 2, my = ms / 2;
    // Tonight's real phase: 0 new, 0.5 full. The glow follows how much is lit.
    const phase = Seasons.moonPhase();
    const lit = (1 - Math.cos(phase * Math.PI * 2)) / 2;
    const mg = m.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 3.2);
    mg.addColorStop(0, th.moon.glow);
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    m.globalAlpha = 0.25 + 0.75 * lit;
    m.fillStyle = mg;
    m.fillRect(0, 0, ms, ms);
    // The dark side, faintly lit by earthshine.
    m.globalAlpha = 0.12;
    m.fillStyle = th.moon.color;
    m.beginPath();
    m.arc(mx, my, mr, 0, Math.PI * 2);
    m.fill();
    m.globalAlpha = 1;
    // The lit part: the limb on the sunward side (right while waxing), closed
    // by the terminator, a half-ellipse that bulges sunward for a crescent.
    const k = Math.cos(phase * Math.PI * 2), right = phase < 0.5;
    m.beginPath();
    m.arc(mx, my, mr, -Math.PI / 2, Math.PI / 2, !right);
    m.ellipse(mx, my, mr * Math.abs(k), mr, 0, Math.PI / 2, -Math.PI / 2, k > 0 ? right : !right);
    m.closePath();
    m.fill();
    m.save();
    m.clip();
    m.fillStyle = 'rgba(0,0,0,0.08)';
    [[-0.3, -0.2, 0.22], [0.25, 0.15, 0.3], [0.05, -0.45, 0.12], [-0.2, 0.4, 0.15]].forEach(([dx, dy, r]) => {
      m.beginPath();
      m.arc(mx + dx * mr, my + dy * mr, r * mr, 0, Math.PI * 2);
      m.fill();
    });
    m.restore();
    this.layers = {
      base, mix, moon,
      moonX: w * (portrait ? 0.86 : 0.82) - ms / 2, moonY: h * (portrait ? 0.05 : 0.13) - ms / 2,
      nebulae: th.nebula.map(col => radial(col)),
      fog: radial('rgba(200,255,220,1)', 64),
      glow: radial('rgba(255,255,255,1)', 32),
    };
  },

  seed() {
    const rng = U.rng(42);
    const n = Math.round((this.w * this.h) / 2600);
    this.stars = Array.from({ length: Math.min(500, n) }, () => ({
      x: rng() * this.w, y: rng() * this.h, r: rng() ** 3 * 1.8 + 0.3,
      tw: rng() * Math.PI * 2, sp: 0.5 + rng() * 2.5, hue: rng(),
    }));
    this.motes = Array.from({ length: 36 }, () => this.newMote(rng, true));
  },

  newMote(rng = Math.random, anywhere = false, type = this.theme?.ambient) {
    const fall = FALLING.has(type);
    return {
      x: rng() * this.w, y: anywhere ? rng() * this.h : fall ? -20 : this.h + 20,
      r: 8 + rng() * 60, vx: (rng() - 0.5) * 12, vy: fall ? 16 + rng() * 34 : -(6 + rng() * 22),
      a: 0.05 + rng() * 0.12, rot: rng() * 6, life: 0, phase: rng() * 6, c: Math.floor(rng() * 12),
    };
  },

  draw(dt) {
    if (!this.theme || !this.ctx || !this.layers.base) return;
    this.t += dt;
    this.excitement = Math.max(0, this.excitement - dt * 0.6);
    const g = this.ctx, th = this.theme, w = this.w, h = this.h, t = this.t;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const L = this.layers;
    const sw = L.mix.width, sh = L.mix.height;
    const mg = L.mix.getContext('2d');
    mg.globalCompositeOperation = 'source-over';
    mg.drawImage(L.base, 0, 0);
    // Drifting nebulae, stamped additively onto the small buffer.
    mg.globalCompositeOperation = 'lighter';
    L.nebulae.forEach((img, i) => {
      const nx = sw * (0.25 + 0.5 * Math.sin(t * 0.03 + i * 2.1) * 0.6 + i * 0.25);
      const ny = sh * (0.3 + 0.25 * Math.cos(t * 0.025 + i * 1.7) + i * 0.15);
      const rad = Math.max(sw, sh) * (0.35 + 0.08 * Math.sin(t * 0.1 + i));
      mg.drawImage(img, nx - rad, ny - rad, rad * 2, rad * 2);
    });
    g.imageSmoothingEnabled = true;
    g.drawImage(L.mix, 0, 0, w, h);
    g.drawImage(L.moon, L.moonX, L.moonY);

    // Twinkling stars.
    const boost = 1 + this.excitement * 1.5;
    for (const s of this.stars) {
      const a = (0.45 + 0.55 * Math.sin(t * s.sp + s.tw)) * Math.min(1, boost * 0.8);
      g.globalAlpha = Math.max(0, Math.min(1, a));
      g.fillStyle = s.hue > 0.85 ? th.ui.accent : '#ffffff';
      if (s.r < 1.3) {
        g.fillRect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
      } else {
        g.beginPath();
        g.arc(s.x, s.y, s.r * (s.r > 1.6 ? boost : 1), 0, Math.PI * 2);
        g.fill();
      }
      if (s.r > 1.7) {
        g.globalAlpha *= 0.5;
        g.fillRect(s.x - s.r * 3, s.y - 0.4, s.r * 6, 0.8);
        g.fillRect(s.x - 0.4, s.y - s.r * 3, 0.8, s.r * 6);
      }
    }
    g.globalAlpha = 1;

    this.drawConstellation(g, dt);

    // Shooting stars.
    if (!U.reducedMotion() && Math.random() < dt * (0.12 + this.excitement)) {
      this.shooting.push({ x: Math.random() * w, y: Math.random() * h * 0.5, vx: -(300 + Math.random() * 400), vy: 150 + Math.random() * 200, life: 1 });
    }
    this.shooting = this.shooting.filter(s => (s.life -= dt * 1.2) > 0);
    for (const s of this.shooting) {
      s.x += s.vx * dt; s.y += s.vy * dt;
      const tail = g.createLinearGradient(s.x, s.y, s.x - s.vx * 0.18, s.y - s.vy * 0.18);
      tail.addColorStop(0, `rgba(255,255,255,${s.life})`);
      tail.addColorStop(1, 'rgba(255,255,255,0)');
      g.strokeStyle = tail;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(s.x, s.y);
      g.lineTo(s.x - s.vx * 0.18, s.y - s.vy * 0.18);
      g.stroke();
    }

    // Theme ambience, then the festival's effect over it.
    this.drawMotes(g, this.motes, th.ambient, th.ambientColors, dt);
    const f = this.festive;
    if (f && !U.reducedMotion()) this.drawMotes(g, f.motes, f.src.type, f.src.colors, dt, f.src.slow);
    g.globalAlpha = 1;
  },

  // Move and draw one set of ambient particles of the given kind.
  drawMotes(g, motes, type, colors, dt, slow = false) {
    const w = this.w, h = this.h;
    const fall = FALLING.has(type);
    const speed = (type === 'fog' ? 0.25 : type === 'fireflies' ? 0.3 : 1) * (slow ? 0.6 : 1);
    for (const m of motes) {
      m.life += dt;
      m.x += m.vx * dt;
      m.y += m.vy * dt * speed;
      if ((fall ? m.y > h + 40 : m.y < -80) || m.x < -100 || m.x > w + 100) Object.assign(m, this.newMote(Math.random, false, type));
      if (type === 'fog') {
        g.globalAlpha = m.a * 0.6;
        g.drawImage(this.layers.fog, m.x - m.r * 3, m.y + h * 0.35 - m.r * 3, m.r * 6, m.r * 6);
        g.globalAlpha = 1;
      } else if (type === 'embers') {
        g.fillStyle = `rgba(255,${120 + Math.round(80 * Math.sin(m.life * 3 + m.phase))},60,${0.5 + 0.4 * Math.sin(m.life * 4 + m.phase)})`;
        g.beginPath();
        g.arc(m.x + Math.sin(m.life + m.phase) * 10, m.y, 1 + m.r / 40, 0, Math.PI * 2);
        g.fill();
      } else if (type === 'sparkles') {
        const a = 0.4 + 0.6 * Math.abs(Math.sin(m.life * 2 + m.phase));
        g.fillStyle = `rgba(255,220,240,${a})`;
        const s = 1.5 + m.r / 30;
        g.save();
        g.translate(m.x + Math.sin(m.life * 0.8 + m.phase) * 20, m.y);
        g.rotate(m.life);
        g.fillRect(-s * 2, -0.6, s * 4, 1.2);
        g.fillRect(-0.6, -s * 2, 1.2, s * 4);
        g.restore();
      } else if (type === 'snow') {
        g.globalAlpha = 0.5 + 0.4 * Math.abs(Math.sin(m.life * 0.7 + m.phase));
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(m.x + Math.sin(m.life * 0.9 + m.phase) * 14, m.y, 0.8 + m.r / 26, 0, Math.PI * 2);
        g.fill();
      } else if (type === 'leaves') {
        // Leaves and petals tumble: spin, sway and a flutter that flattens them.
        const size = 2.5 + m.r / 22;
        g.save();
        g.translate(m.x + Math.sin(m.life * 1.1 + m.phase) * 22, m.y);
        g.rotate(m.rot + m.life * (1 + (m.c % 3) * 0.4));
        g.scale(1, 0.3 + 0.7 * Math.abs(Math.sin(m.life * 2 + m.phase)));
        g.globalAlpha = 0.8;
        g.fillStyle = colors?.[m.c % colors.length] || '#ffb057';
        g.beginPath();
        g.ellipse(0, 0, size * 1.7, size, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      } else if (type === 'fireflies') {
        const blink = Math.max(0, Math.sin(m.life * 1.6 + m.phase * 3));
        const x = m.x + Math.sin(m.life * 0.7 + m.phase) * 26, y = m.y + Math.cos(m.life * 0.5 + m.phase) * 14;
        g.globalAlpha = blink * 0.55;
        g.drawImage(this.layers.glow, x - 9, y - 9, 18, 18);
        g.globalAlpha = 0.25 + blink * 0.75;
        g.fillStyle = '#eaff8a';
        g.beginPath();
        g.arc(x, y, 1.5, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillStyle = `rgba(255,240,200,${0.25 + 0.35 * Math.abs(Math.sin(m.life + m.phase))})`;
        g.beginPath();
        g.arc(m.x, m.y, 0.8 + m.r / 50, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
  },
};
