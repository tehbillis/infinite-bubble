'use strict';
// Drawing helpers: cached orb sprites and the animated sky behind everything.

const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
const SYMBOL_FONT = '"Segoe UI Symbol","Noto Sans Symbols","Noto Sans Symbols 2","DejaVu Sans",serif';

// Text drawn as a flat print, emoji included: glyphs on orbs and badges are
// printed like an engraving, whatever the font would draw. With only `color`
// it is a silhouette in that colour. Given `light`, it is a two-tone woodcut:
// an outline and the dark parts in `color`, the light parts in `light`, so a
// ghost keeps its eyes and a pumpkin its face. Drawn at the canvas's own
// scale so it stays crisp.
function inkText(g, text, x, y, px, color, { font = EMOJI_FONT, light = null } = {}) {
  const k = Math.max(1, Math.hypot(g.getTransform().a, g.getTransform().b));
  const s = Math.ceil(px * 1.7 * k);
  const cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const c = cv.getContext('2d', { willReadFrequently: !!light });
  c.font = `${font === EMOJI_FONT ? '' : 'bold '}${px * k}px ${font}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, s / 2, s / 2);
  const draw = (img, dx = 0, dy = 0) => g.drawImage(img, x - s / k / 2 + dx, y - s / k / 2 + dy, s / k, s / k);
  if (light) {
    const tone = c.getImageData(0, 0, s, s);
    const ink = hexRgb(color), pale = hexRgb(light), d = tone.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const luma = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      const t = luma < 0.42 ? ink : pale;
      d[i] = t[0]; d[i + 1] = t[1]; d[i + 2] = t[2];
    }
    // The outline: the silhouette in ink, stamped round the glyph.
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = color;
    c.fillRect(0, 0, s, s);
    const w = Math.max(0.6, px * 0.05);
    for (let a = 0; a < 8; a++) draw(cv, Math.cos(a * Math.PI / 4) * w, Math.sin(a * Math.PI / 4) * w);
    c.globalCompositeOperation = 'source-over';
    c.putImageData(tone, 0, 0);
    draw(cv);
    return;
  }
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = color;
  c.fillRect(0, 0, s, s);
  draw(cv);
}

const hexRgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

// A colour mixed towards another, as hex: mixHex('#d2a64a', '#140f1c', 0.5).
function mixHex(a, b, t) {
  const pa = hexRgb(a), pb = hexRgb(b);
  return '#' + pa.map((v, i) => Math.round(v * (1 - t) + pb[i] * t).toString(16).padStart(2, '0')).join('');
}

// The black of the deck: the theme's card stock, darkened.
const jetOf = theme => mixHex(theme.ui.card, '#000000', 0.65);

// Light and finish for the special orbs, drawn the way the colour orbs are
// lacquered: board units, an orb's own radius passed in (0.9 of GRID.R).
// Shared by the sprites below and the live drawing in game.js.
const Lacquer = {
  TAU: Math.PI * 2,
  mix: mixHex,
  rgba: (hex, a) => `rgba(${hexRgb(hex).join(',')},${Math.max(0, Math.min(1, a))})`,
  // The deck's inks: its foil, seal colour, card stock and black.
  pal: theme => ({ foil: theme.ui.foil, seal: theme.ui.seal, card: theme.ui.card, card2: theme.ui.card2, jet: jetOf(theme) }),
  // A lacquered sphere (or ellipse) lit from the upper left.
  sphere(g, cx, cy, rx, ry, fill) {
    g.save();
    g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); g.clip();
    const r = Math.max(rx, ry);
    const gr = g.createRadialGradient(cx - rx * 0.38, cy - ry * 0.42, r * 0.04, cx + rx * 0.1, cy + ry * 0.1, r * 1.45);
    gr.addColorStop(0, mixHex(fill, '#ffffff', 0.5));
    gr.addColorStop(0.3, fill);
    gr.addColorStop(0.78, mixHex(fill, '#000000', 0.38));
    gr.addColorStop(1, mixHex(fill, '#000000', 0.7));
    g.fillStyle = gr;
    g.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);
    g.restore();
  },
  // Light catching the far edge, lower right, in the sphere's own colour.
  rimLight(g, cx, cy, rx, ry, base, strength = 0.9) {
    g.save();
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.moveTo(cx - rx * 0.09 + rx * 0.95, cy - ry * 0.11);
    g.ellipse(cx - rx * 0.09, cy - ry * 0.11, rx * 0.95, ry * 0.95, 0, 0, Math.PI * 2);
    const L = g.createLinearGradient(cx - rx * 0.5, cy - ry * 0.6, cx + rx * 0.7, cy + ry * 0.75);
    const c = mixHex(base, '#ffffff', 0.45);
    L.addColorStop(0, Lacquer.rgba(c, 0));
    L.addColorStop(0.55, Lacquer.rgba(c, 0.2 * strength));
    L.addColorStop(1, Lacquer.rgba(mixHex(base, '#ffffff', 0.5), strength));
    g.fillStyle = L;
    g.fill('evenodd');
    g.restore();
  },
  // The hard white highlight every orb carries.
  gloss(g, cx, cy, r, a = 0.92) {
    g.fillStyle = `rgba(255,255,255,${a})`;
    g.beginPath(); g.ellipse(cx - r * 0.4, cy - r * 0.5, r * 0.24, r * 0.12, -0.7, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(cx - r * 0.1, cy - r * 0.7, r * 0.055, 0, Math.PI * 2); g.fill();
  },
  glow(g, x, y, r0, r1, color, a) {
    const gr = g.createRadialGradient(x, y, r0, x, y, r1);
    gr.addColorStop(0, Lacquer.rgba(color, a));
    gr.addColorStop(1, Lacquer.rgba(color, 0));
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r1, 0, Math.PI * 2); g.fill();
  },
  // The deck's foil with a glint passing over it now and then (t in seconds).
  foilGrad(g, foil, t, r) {
    const p = ((t * 0.5) % 2.4) - 0.7;
    const gr = g.createLinearGradient(-r, -r, r, r);
    [[0, foil], [p - 0.24, foil], [p, '#fffbea'], [p + 0.24, foil], [1, foil]]
      .filter(([k]) => k >= 0 && k <= 1).forEach(([k, c]) => gr.addColorStop(k, c));
    return gr;
  },
  // A four-pointed twinkle.
  sparkle(g, x, y, s, color) {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, y - s); g.quadraticCurveTo(x, y, x + s, y); g.quadraticCurveTo(x, y, x, y + s);
    g.quadraticCurveTo(x, y, x - s, y); g.quadraticCurveTo(x, y, x, y - s); g.fill();
  },
};

// The bramble wreath of a thorn-locked orb: a braided living vine on the
// orb's edge, thorns tipped in the deck's foil reaching out past it, two
// leaves and a rosebud in the deck's seal colour. `r` is the orb's radius;
// `turn` turns where the thorns, leaves and bud fall (the light stays put).
const Bramble = {
  // Living green, nudged toward the deck's card colours.
  stem: theme => ({ dk: mixHex('#173414', theme.ui.card, 0.25), md: mixHex('#2f6a26', theme.ui.card2, 0.15), hi: '#7fbf5a' }),
  // A lacquered tube along a path: dark edge, body, and a highlight up-left.
  tube(g, path, w, S) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = S.dk; g.lineWidth = w; path(); g.stroke();
    g.strokeStyle = S.md; g.lineWidth = w * 0.62; path(); g.stroke();
    g.save(); g.translate(-w * 0.14, -w * 0.18);
    g.strokeStyle = Lacquer.rgba(S.hi, 0.75); g.lineWidth = w * 0.2; path(); g.stroke();
    g.restore();
  },
  // A thorn at (x, y) pointing along angle a: dark body, foil tip.
  thorn(g, x, y, a, len, wid, body, tip) {
    const nx = Math.cos(a + Math.PI / 2), ny = Math.sin(a + Math.PI / 2), ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
    g.fillStyle = body;
    g.beginPath(); g.moveTo(x + nx * wid, y + ny * wid); g.quadraticCurveTo(x + Math.cos(a) * len * 0.5, y + Math.sin(a) * len * 0.5, ex, ey); g.lineTo(x - nx * wid, y - ny * wid); g.closePath(); g.fill();
    g.fillStyle = tip;
    const mx = x + Math.cos(a) * len * 0.55, my = y + Math.sin(a) * len * 0.55;
    g.beginPath(); g.moveTo(mx + nx * wid * 0.45, my + ny * wid * 0.45); g.lineTo(ex, ey); g.lineTo(mx - nx * wid * 0.45, my - ny * wid * 0.45); g.closePath(); g.fill();
  },
  leaf(g, x, y, a, s, S) {
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = S.md; g.strokeStyle = S.dk; g.lineWidth = s * 0.12;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.5, -s * 0.45, s, 0); g.quadraticCurveTo(s * 0.5, s * 0.45, 0, 0); g.fill(); g.stroke();
    g.strokeStyle = Lacquer.rgba(S.hi, 0.7); g.lineWidth = s * 0.08;
    g.beginPath(); g.moveTo(s * 0.1, 0); g.lineTo(s * 0.85, 0); g.stroke();
    g.restore();
  },
  rose(g, x, y, s, seal) {
    Lacquer.sphere(g, x, y, s, s, seal);
    g.strokeStyle = Lacquer.rgba(mixHex(seal, '#000000', 0.6), 0.8); g.lineWidth = s * 0.16; g.lineCap = 'round';
    g.beginPath(); g.arc(x + s * 0.05, y + s * 0.05, s * 0.5, -0.4, 2.6); g.stroke();
    g.beginPath(); g.arc(x - s * 0.05, y, s * 0.22, 1.8, 5.2); g.stroke();
    Lacquer.gloss(g, x, y, s, 0.7);
  },
  wreath(g, r, theme, turn = 0) {
    const S = Bramble.stem(theme), foil = theme.ui.foil, r0 = r * 0.96, TAU = Math.PI * 2;
    for (const sgn of [1, -1]) {
      const path = () => {
        g.beginPath();
        for (let i = 0; i <= 72; i++) {
          const a = (i / 72) * TAU, rr = r0 + Math.sin((a - turn) * 7) * r * 0.05 * sgn;
          g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr);
        }
      };
      Bramble.tube(g, path, r * 0.15, S);
    }
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.15 + turn, rr = r * 1.02;
      Bramble.thorn(g, Math.cos(a) * rr, Math.sin(a) * rr, a + (i % 2 ? 0.3 : -0.3), r * 0.32, r * 0.095, S.dk, foil);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.45 + turn, rr = r * 0.87;
      Bramble.thorn(g, Math.cos(a) * rr, Math.sin(a) * rr, a + Math.PI + 0.4, r * 0.16, r * 0.05, S.dk, foil);
    }
    const at = a => [Math.cos(a + turn) * r0, Math.sin(a + turn) * r0];
    Bramble.leaf(g, ...at(2.5), 2.5 + turn + 1.9, r * 0.3, S);
    Bramble.leaf(g, ...at(0.9), 0.9 + turn - 1.8, r * 0.26, S);
    Bramble.rose(g, ...at(-0.75), r * 0.2, theme.ui.seal);
  },
};

// The crystal shell: a clear cut hexagon over the orb, and while it has two
// hits left a frosted hexagon frame round it, which the first hit knocks off.
// Ink outlines with a white edge, so the ice reads on white orbs too. `r` is
// the orb's radius.
const Shell = {
  // Light falls from the upper left, as on the orbs.
  lit: a => 0.5 + 0.5 * Math.cos(a - Math.atan2(-0.8, -0.6)),
  // Pointy-top hexagon corners, radius r.
  hex: r => Array.from({ length: 6 }, (_, i) => [Math.cos(Math.PI / 6 + (i / 6) * Math.PI * 2) * r, Math.sin(Math.PI / 6 + (i / 6) * Math.PI * 2) * r]),
  lerp: ([ax, ay], [bx, by], k) => [ax + (bx - ax) * k, ay + (by - ay) * k],
  poly(g, pts) { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); },
  // A facet's wash: lit faces nearly white, faces in shade ice blue.
  face: (b, a0, a1) => Lacquer.rgba(mixHex('#5d9cc6', '#f4fcff', b), a0 + (a1 - a0) * b),
  // Frost: nearly opaque, white where lit and ice blue in shade.
  frost: b => Lacquer.rgba(mixHex('#93c2e4', '#f7fcff', b), 0.84 + 0.12 * b),
  // A ring of facets between outer corners O and inner corners I.
  band(g, O, I, J, r, o) {
    const n = O.length, ink = o.ink;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, q = [O[i], O[j], I[j], I[i]];
      const cx = q.reduce((t, p) => t + p[0], 0) / 4, cy = q.reduce((t, p) => t + p[1], 0) / 4, b = Shell.lit(Math.atan2(cy, cx));
      g.fillStyle = o.frost ? Shell.frost(b) : Shell.face(b, o.a0, o.a1);
      Shell.poly(g, [I[i], O[i], O[j], I[j]]); g.fill();
      if (o.frost) {
        // A brighter line along each facet's inner edge, so the bevel reads as cut.
        const a = Shell.lerp(I[i], O[i], 0.3), c = Shell.lerp(I[j], O[j], 0.3);
        g.strokeStyle = `rgba(255,255,255,${0.35 + 0.5 * b})`; g.lineWidth = r * 0.035;
        g.beginPath(); g.moveTo(...Shell.lerp(a, c, 0.08)); g.lineTo(...Shell.lerp(a, c, 0.92)); g.stroke();
      }
    }
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = r * 0.03;
    g.beginPath(); for (let i = 0; i < n; i++) { g.moveTo(...I[i]); g.lineTo(...O[i]); } g.stroke();
    const outlines = () => { Shell.poly(g, O); I.forEach(([x, y], k) => g[k ? 'lineTo' : 'moveTo'](x, y)); g.closePath(); };
    g.lineJoin = 'round';
    g.strokeStyle = Lacquer.rgba(J, 0.9); g.lineWidth = ink; outlines(); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.92)'; g.lineWidth = ink * 0.4; outlines(); g.stroke();
  },
  // The clear window over the glyph: a thin wash and a streak of light.
  pane(g, I) {
    g.fillStyle = 'rgba(225,245,255,0.14)'; Shell.poly(g, I); g.fill();
    const r = Math.hypot(...I[0]);
    g.save(); Shell.poly(g, I); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.24)';
    g.beginPath(); g.moveTo(-r, -r * 0.1); g.lineTo(-r * 0.1, -r); g.lineTo(r * 0.12, -r); g.lineTo(-r, r * 0.12); g.closePath(); g.fill();
    g.restore();
  },
  // Crack lines: ink with a white edge beside it.
  cracks(g, line, J, w) {
    g.lineJoin = 'round'; g.lineCap = 'round';
    const path = () => { g.beginPath(); line.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); };
    g.strokeStyle = Lacquer.rgba(J, 0.85); g.lineWidth = w; path(); g.stroke();
    g.save(); g.translate(-w * 0.35, -w * 0.35);
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = w * 0.4; path(); g.stroke();
    g.restore();
  },
  draw(g, r, theme, hp) {
    const J = jetOf(theme), I = Shell.hex(r * 0.78), O = Shell.hex(r * 1.12), L = Shell.lerp;
    Shell.pane(g, I);
    Shell.band(g, O, I, J, r, { a0: 0.42, a1: 0.8, ink: r * 0.08 });
    if (hp > 1) Shell.band(g, Shell.hex(r * 1.38), Shell.hex(r * 1.15), J, r, { frost: true, ink: r * 0.085 });
    // One hit left: a short crack along the lower-right bevel, off the glyph.
    else Shell.cracks(g, [L(I[0], O[0], 0.5), L(L(I[0], I[1], 0.4), L(O[0], O[1], 0.4), 0.6), L(L(I[0], I[1], 0.7), L(O[0], O[1], 0.7), 0.3), L(I[1], O[1], 0.55)], J, r * 0.055);
  },
  // Where its glint twinkles: the top corner of the outer band (y; x is 0).
  glint: (r, hp) => (hp > 1 ? -r * 1.265 : -r * 0.95),
};

// A puff of veil smoke is painted this big (in GRID.R) and scaled to size.
const PUFF_R = 1.2;
// Sprites whose art reaches past the usual margin round the orb.
const WIDE_SPRITES = new Set(['crystal']);

// Nightshade, cauldrons and lunar mirrors, finished like the deck's cards.
// Their sprites (OVERLAYS) paint the still parts with the foil flat; game.js
// draws the moving parts live between a base sprite and a top one: the
// foil's glint (the foil painted again with Lacquer.foilGrad, only while the
// glint is on it), bubbles, the boil-over. Board units about the piece's
// centre; `r` is an orb's radius (0.9 of GRID.R).
const BlockerArt = {
  SHADE: { dome: '#3a1868', rim: '#b98cff', petal: '#9b5cff' }, // violet lacquer, its lit edge, its flower
  IRON: '#3a3644',
  BREW: '#3ddc84', BREW_HI: '#c4ffdf', BREW_DARK: '#0d4a2c',
  PRISM: ['#ff4f6d', '#ffb627', '#3fe0a0', '#58b8ff', '#9a63ff'],

  // Whether Lacquer.foilGrad's glint is on the foil at time t. When it
  // isn't, the foil is flat, as the sprites paint it.
  glinting: t => { const p = ((t * 0.5) % 2.4) - 0.7; return p >= 0 && p <= 1; },

  // ---- Nightshade: a tarot seal in violet lacquer ----
  // A pointed leaf from 0,0 to 0,-len.
  leaf(g, len, wid) {
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(wid, -len * 0.45, 0, -len);
    g.quadraticCurveTo(-wid, -len * 0.45, 0, 0);
    g.closePath();
  },
  // The sprig engraved on the seal in `foil` (flat, or glinting): a border
  // of dots as on a card, the stem, two leaves with their ribs cut in the
  // lacquer's colour and, out of flower, three shaded berries.
  sprig(g, r, foil, flower) {
    const A = BlockerArt, ink = A.SHADE.dome, TAU = Math.PI * 2;
    g.fillStyle = foil; g.strokeStyle = foil;
    g.beginPath();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU, d = r * (i % 7 ? 0.022 : 0.05), x = Math.cos(a) * r * 0.84, y = Math.sin(a) * r * 0.84;
      g.moveTo(x + d, y); g.arc(x, y, d, 0, TAU);
    }
    g.fill();
    g.lineCap = 'round';
    g.lineWidth = r * 0.075;
    g.beginPath(); g.moveTo(r * 0.06, r * 0.66); g.bezierCurveTo(r * 0.14, r * 0.28, -r * 0.14, r * 0.04, 0, -r * 0.3); g.stroke();
    for (const [x, y, a, len] of [[0.08, 0.36, -1.15, 0.5], [-0.03, 0.1, 1.05, 0.44]]) {
      g.save(); g.translate(r * x, r * y); g.rotate(a);
      A.leaf(g, r * len, r * 0.2); g.fillStyle = foil; g.fill();
      g.strokeStyle = ink; g.lineWidth = r * 0.028;
      g.beginPath(); g.moveTo(0, -r * len * 0.08); g.lineTo(0, -r * len * 0.8); g.stroke();
      g.restore();
    }
    if (flower) return;
    for (const [x, y] of [[-0.19, -0.36], [0.17, -0.4], [-0.01, -0.58]]) {
      g.fillStyle = foil;
      g.beginPath(); g.arc(r * x, r * y, r * 0.15, 0, TAU); g.fill();
      g.fillStyle = Lacquer.rgba(ink, 0.55);
      g.beginPath(); g.arc(r * x, r * y, r * 0.15, -0.2, Math.PI * 0.95); g.arc(r * (x - 0.03), r * (y - 0.03), r * 0.13, Math.PI * 0.95, -0.2, true); g.fill();
    }
  },
  // In flower: foil rays fanning out behind it, as on The Star.
  rays(g, r, foil) {
    g.fillStyle = Lacquer.rgba(foil, 0.85);
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, len = i % 2 ? 1.16 : 1.32;
      g.moveTo(Math.cos(a - 0.07) * r * 0.9, Math.sin(a - 0.07) * r * 0.9);
      g.lineTo(Math.cos(a) * r * len, Math.sin(a) * r * len);
      g.lineTo(Math.cos(a + 0.07) * r * 0.9, Math.sin(a + 0.07) * r * 0.9);
      g.closePath();
    }
    g.fill();
  },
  // A nightshade flower, fully open, petals `fr` long: five swept-back violet
  // petals outlined in the deck's foil, round a yellow cone.
  flower(g, fr, foil) {
    const A = BlockerArt, TAU = Math.PI * 2;
    for (let i = 0; i < 5; i++) {
      g.save();
      g.rotate((i / 5) * TAU - Math.PI / 2 + 0.3);
      const pg = g.createLinearGradient(0, 0, 0, -fr);
      pg.addColorStop(0, mixHex(A.SHADE.petal, '#000000', 0.25));
      pg.addColorStop(1, mixHex(A.SHADE.petal, '#ffffff', 0.35));
      A.leaf(g, fr, fr * 0.36); g.strokeStyle = foil; g.lineWidth = fr * 0.152; g.lineJoin = 'round'; g.stroke();
      A.leaf(g, fr, fr * 0.36); g.fillStyle = pg; g.fill();
      g.restore();
    }
    g.fillStyle = foil;
    g.beginPath(); g.arc(0, 0, fr * 0.3, 0, TAU); g.fill();
    const cg = g.createRadialGradient(-fr * 0.08, -fr * 0.1, 0, 0, 0, fr * 0.26);
    cg.addColorStop(0, '#fff3a0'); cg.addColorStop(1, '#f2b01e');
    g.fillStyle = cg;
    g.beginPath(); g.moveTo(0, -fr * 0.3); g.lineTo(fr * 0.2, fr * 0.16); g.lineTo(-fr * 0.2, fr * 0.16); g.closePath(); g.fill();
  },

  // ---- Cauldron: a pot of lacquered iron, its lip and handles in foil ----
  // Where its body and mouth sit.
  pot: r => ({ by: r * 0.14, brx: r, bry: r * 0.84, my: -r * 0.5, mrx: r * 0.86, mry: r * 0.22 }),
  brewFill(g, x, y, r, lit) {
    const A = BlockerArt, gr = g.createRadialGradient(x - r * 0.2, y - r * 0.2, 0, x, y, r);
    if (lit) { gr.addColorStop(0, A.BREW_HI); gr.addColorStop(0.45, A.BREW); gr.addColorStop(1, A.BREW_DARK); }
    else { gr.addColorStop(0, '#1e5a3c'); gr.addColorStop(1, '#06140d'); }
    return gr;
  },
  // Where the brew's surface is, `c` orbs in (CAULDRON_FULL: boiling over).
  surface(r, c) {
    const { my, mrx, mry } = BlockerArt.pot(r), lvl = Math.min(c, CAULDRON_FULL) / CAULDRON_FULL;
    return { sy: my + r * 0.03 + (1 - lvl) * r * 0.08, srx: mrx * 0.82 * (0.84 + 0.16 * lvl), sry: mry * 0.68 * (0.72 + 0.28 * lvl) };
  },
  // The pot, `c` orbs in: three feet, foil handles and lip, a pip lit green
  // for each orb (CAULDRON_FULL of them), and the brew higher and brighter as
  // it fills. (The shine
  // on the lip is drawn live, over the lip's glint: lipShine.)
  cauldron(g, r, theme, c) {
    const A = BlockerArt, foil = theme.ui.foil, metal = A.IRON, TAU = Math.PI * 2;
    const { by, brx, bry, my, mrx, mry } = A.pot(r);
    g.fillStyle = mixHex(metal, '#000000', 0.4);
    for (const [x, y] of [[-0.56, 0.86], [0.56, 0.86], [0, 0.97]]) { g.beginPath(); g.ellipse(r * x, r * y, r * 0.15, r * 0.16, 0, 0, TAU); g.fill(); }
    g.strokeStyle = foil; g.lineWidth = r * 0.08;
    for (const s of [-1, 1]) { g.beginPath(); g.arc(s * r * 0.99, -r * 0.26, r * 0.15, 0, TAU); g.stroke(); }
    Lacquer.sphere(g, 0, by, brx, bry, metal);
    Lacquer.rimLight(g, 0, by, brx, bry, foil, 0.7);
    const pips = CAULDRON_FULL, gap = (r * 1.32) / pips, pr = r * Math.min(0.15, 0.52 / pips);
    for (let i = 0; i < pips; i++) {
      const x = (i - (pips - 1) / 2) * gap, y = r * 0.38, lit = i < c;
      if (lit) Lacquer.glow(g, x, y, pr * 0.4, pr * 2.4, A.BREW, 0.5);
      g.fillStyle = lit ? A.brewFill(g, x, y, pr, true) : mixHex(metal, '#000000', 0.62);
      g.beginPath(); g.arc(x, y, pr, 0, TAU); g.fill();
      g.strokeStyle = foil; g.lineWidth = r * 0.05; g.stroke();
    }
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.beginPath(); g.ellipse(-r * 0.55, -r * 0.06, r * 0.17, r * 0.075, -0.5, 0, TAU); g.fill();
    g.fillStyle = foil;
    g.beginPath(); g.ellipse(0, my, mrx, mry, 0, 0, TAU); g.fill();
    const mouth = () => { g.beginPath(); g.ellipse(0, my + r * 0.02, mrx * 0.82, mry * 0.68, 0, 0, TAU); };
    g.fillStyle = '#0a090d'; mouth(); g.fill();
    g.save(); mouth(); g.clip();
    const { sy, srx, sry } = A.surface(r, c);
    g.fillStyle = A.brewFill(g, 0, sy, srx, c > 0);
    g.beginPath(); g.ellipse(0, sy, srx, sry, 0, 0, TAU); g.fill();
    g.restore();
  },
  // The lip and the handles again in `foil` (glinting): the lip round the
  // mouth, the handles where the pot leaves them showing.
  potFoil(g, r, foil) {
    const { by, brx, bry, my, mrx, mry } = BlockerArt.pot(r), TAU = Math.PI * 2;
    g.fillStyle = foil;
    g.beginPath(); g.ellipse(0, my, mrx, mry, 0, 0, TAU);
    g.moveTo(mrx * 0.82, my + r * 0.02); g.ellipse(0, my + r * 0.02, mrx * 0.82, mry * 0.68, 0, 0, TAU);
    g.fill('evenodd');
    g.save();
    g.beginPath(); g.rect(-r * 1.4, -r * 1.4, r * 2.8, r * 2.8);
    g.moveTo(brx, by); g.ellipse(0, by, brx, bry, 0, 0, TAU);
    g.clip('evenodd');
    g.strokeStyle = foil; g.lineWidth = r * 0.08;
    for (const s of [-1, 1]) { g.beginPath(); g.arc(s * r * 0.99, -r * 0.26, r * 0.15, 0, TAU); g.stroke(); }
    g.restore();
  },
  lipShine(g, r) {
    const { my, mrx, mry } = BlockerArt.pot(r);
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.beginPath(); g.ellipse(-mrx * 0.55, my - mry * 0.45, r * 0.12, r * 0.04, -0.25, 0, Math.PI * 2); g.fill();
  },

  // ---- Lunar mirror: chrome glass holding the deck's sky, in a beaded frame ----
  GLASS: 0.68, // the glass's radius, of the orb's
  // The frame's foil ring, in `foil` (flat, or glinting).
  ring(g, r, foil) {
    g.fillStyle = foil;
    g.beginPath(); g.arc(0, 0, r * 0.96, 0, Math.PI * 2); g.moveTo(r * 0.69, 0); g.arc(0, 0, r * 0.69, 0, Math.PI * 2, true);
    g.fill('evenodd');
  },
  // Over the ring: light and shade raising it, and twelve beads.
  relief(g, r, foil) {
    const rel = g.createLinearGradient(-r, -r, r, r);
    rel.addColorStop(0, 'rgba(255,255,255,0.4)'); rel.addColorStop(0.5, 'rgba(255,255,255,0)'); rel.addColorStop(1, 'rgba(0,0,0,0.45)');
    BlockerArt.ring(g, r, rel);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, x = Math.cos(a) * r * 0.83, y = Math.sin(a) * r * 0.83;
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.beginPath(); g.arc(x + r * 0.015, y + r * 0.02, r * 0.06, 0, Math.PI * 2); g.fill();
      g.fillStyle = mixHex(foil, '#ffffff', 0.4);
      g.beginPath(); g.arc(x, y, r * 0.055, 0, Math.PI * 2); g.fill();
    }
  },
  // The glass, radius `gr`: bright sky above, dark ground below, the
  // horizon bowed by the chrome, all in the deck's own sky colours.
  glass(g, gr, sky) {
    g.save();
    g.beginPath(); g.arc(0, 0, gr, 0, Math.PI * 2); g.clip();
    const hz = gr * 0.06;
    const up = g.createLinearGradient(0, -gr, 0, hz);
    up.addColorStop(0, mixHex(sky[2], '#ffffff', 0.9));
    up.addColorStop(0.6, mixHex(sky[2], '#ffffff', 0.62));
    up.addColorStop(1, mixHex(sky[2], '#ffffff', 0.4));
    g.fillStyle = up; g.fillRect(-gr, -gr, gr * 2, gr * 2);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [x, y, s] of [[0.32, -0.62, 0.035], [0.55, -0.3, 0.025], [0.12, -0.32, 0.02], [0.62, -0.58, 0.02]]) { g.beginPath(); g.arc(gr * x, gr * y, gr * s, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); g.moveTo(-gr, hz + gr * 0.3); g.quadraticCurveTo(0, hz - gr * 0.08, gr, hz + gr * 0.3); g.lineTo(gr, gr); g.lineTo(-gr, gr); g.closePath();
    const dn = g.createLinearGradient(0, hz, 0, gr);
    dn.addColorStop(0, mixHex(sky[0], '#000000', 0.35));
    dn.addColorStop(0.55, mixHex(sky[1], '#000000', 0.2));
    dn.addColorStop(1, mixHex(sky[2], '#ffffff', 0.35));
    g.fillStyle = dn; g.fill();
    const band = g.createLinearGradient(0, hz - gr * 0.1, 0, hz + gr * 0.12);
    band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.55, 'rgba(255,255,255,0.55)'); band.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = band; g.fillRect(-gr, hz - gr * 0.1, gr * 2, gr * 0.22);
    const v = g.createRadialGradient(-gr * 0.2, -gr * 0.25, gr * 0.5, 0, 0, gr * 1.05);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.42)');
    g.fillStyle = v; g.fillRect(-gr, -gr, gr * 2, gr * 2);
    g.restore();
  },
  // A soft bar of light sweeping over the glass (k 0..1 as it crosses).
  sweep(g, k, gr, a = 0.75) {
    const u = (k * 2 - 1) * gr * 1.3;
    g.save();
    g.globalAlpha *= Math.sin(k * Math.PI) * a;
    g.beginPath(); g.arc(0, 0, gr, 0, Math.PI * 2);
    g.rotate(Math.PI / 4); // the bar runs corner to corner; the glass, being round, stays put
    const lg = g.createLinearGradient(u - gr * 0.16, 0, u + gr * 0.16, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg; g.fill();
    g.restore();
  },
};

// The still parts of special orbs and blockers, painted once into sprites
// rather than every frame (gradients and text are the costly canvas calls on
// phones). Board units, centred on 0,0, orb radius R. Game draws the moving
// parts (glints, swirls, brew, rings) live. `arg` follows ':' in the sprite
// key, e.g. 'blight:3.6'.
const OVERLAYS = {
  // Veiled orb: a dark smoke-glass ball. The coloured smoke in it, the stars
  // and the lifting are drawn live (Game.drawVeil); this is the glass...
  veilGlass(g, R) { Lacquer.sphere(g, 0, 0, R * 0.9, R * 0.9, '#1d2234'); },
  // ...and its cool rim light and highlight, laid over the smoke.
  veilTop(g, R) {
    Lacquer.rimLight(g, 0, 0, R * 0.9, R * 0.9, '#cfd8ff', 0.85);
    Lacquer.gloss(g, 0, 0, R * 0.9, 0.92);
  },
  // A puff of the veil's smoke, radius PUFF_R: arg is the orb colour it takes,
  // or 'w' for a pale wisp.
  puff(g, R, arg, theme) {
    const c = arg === 'w' ? null : theme.orbs[+arg].fill, pr = R * PUFF_R;
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, pr);
    if (c) { gr.addColorStop(0, Lacquer.rgba(c, 0.8)); gr.addColorStop(0.5, Lacquer.rgba(c, 0.38)); gr.addColorStop(1, Lacquer.rgba(c, 0)); }
    else { gr.addColorStop(0, 'rgba(235,240,255,0.22)'); gr.addColorStop(1, 'rgba(235,240,255,0)'); }
    g.fillStyle = gr;
    g.beginPath(); g.arc(0, 0, pr, 0, Math.PI * 2); g.fill();
  },
  // Lunar mirror (BlockerArt): the frame's dark ground and flat foil ring,
  // and the chrome glass holding the deck's sky. Game draws the foil's glint,
  // the sweep of light and a bounce's flash over them, then mirrorTop: the
  // frame's relief and beads, the glass's rim and shine.
  mirror(g, R, arg, theme) {
    const r = R * 0.9;
    g.fillStyle = mixHex(theme.ui.foil, '#000000', 0.5);
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
    BlockerArt.ring(g, r, theme.ui.foil);
    BlockerArt.glass(g, r * BlockerArt.GLASS, theme.sky);
  },
  mirrorTop(g, R, arg, theme) {
    const r = R * 0.9, gr = r * BlockerArt.GLASS;
    BlockerArt.relief(g, r, theme.ui.foil);
    g.strokeStyle = mixHex(theme.ui.foil, '#000000', 0.55); g.lineWidth = r * 0.04;
    g.beginPath(); g.arc(0, 0, gr, 0, Math.PI * 2); g.stroke();
    Lacquer.gloss(g, 0, 0, gr, 0.95);
  },
  // Nightshade (BlockerArt): a tarot seal in violet lacquer, its sprig
  // engraved in the deck's foil. In flower (walled in, about to bloom) its
  // berries are gone: the flower opening on it (shadeBloom) and the rays
  // fanning behind it (shadeRays) turn, so they are sprites of their own.
  // Game draws the foil's glint over the seal, then shadeTop: the light on
  // its edge and its shine.
  shade(g, R, arg, theme) {
    const r = R * 0.9;
    Lacquer.sphere(g, 0, 0, r, r, BlockerArt.SHADE.dome);
    BlockerArt.sprig(g, r, theme.ui.foil, false);
  },
  shadeFlower(g, R, arg, theme) {
    const r = R * 0.9;
    Lacquer.sphere(g, 0, 0, r, r, BlockerArt.SHADE.dome);
    BlockerArt.sprig(g, r, theme.ui.foil, true);
  },
  shadeTop(g, R) {
    const r = R * 0.9;
    Lacquer.rimLight(g, 0, 0, r, r, BlockerArt.SHADE.rim, 0.9);
    Lacquer.gloss(g, 0, 0, r, 0.88);
  },
  shadeRays(g, R, arg, theme) { BlockerArt.rays(g, R * 0.9, theme.ui.foil); },
  shadeBloom(g, R, arg, theme) { BlockerArt.flower(g, R * 0.9 * 0.42, theme.ui.foil); },
  // Cauldron (BlockerArt): the iron pot, `arg` pops in (3: boiling over),
  // and the green glow over its mouth once it has begun to fill (centred
  // on the mouth, as it reaches past the pot's sprite).
  cauldron(g, R, arg, theme) { BlockerArt.cauldron(g, R * 0.9, theme, Number(arg) || 0); },
  brewGlow(g, R) { Lacquer.glow(g, 0, 0, R * 0.9 * 0.2, R * 0.9 * 1.25, BlockerArt.BREW, 1); },
  // Bramble ring over a thorn-locked orb (each orb draws it at its own angle).
  // Thorn lock: the bramble wreath on the orb's edge. arg 0-2 turns it, so
  // locks side by side don't match.
  thorns(g, R, arg, theme) { Bramble.wreath(g, R * 0.9, theme, [0, 2.2, 4.1][+arg || 0]); },
  // Crystal shell, by hits left (arg 2 or 1). Its glint twinkles live.
  crystal(g, R, arg, theme) { Shell.draw(g, R * 0.9, theme, +arg || 1); },
  // Rainbow halo over a shifting orb (spun live).
  // Tombstone: a runestone (Runestone, below), whole, its glow at rest...
  stone(g, R, arg, theme) {
    const r = R * 0.9;
    Runestone.body(g, theme, r);
    g.globalAlpha = Runestone.GLOW * 0.55; Runestone.glow(g, theme, r); g.globalAlpha = 1;
    Runestone.carving(g, theme, r);
  },
  // ...and in three layers, so the glow can breathe between them.
  runeBase(g, R, arg, theme) { Runestone.body(g, theme, R * 0.9); },
  runeGlow(g, R, arg, theme) { Runestone.glow(g, theme, R * 0.9); },
  runeTop(g, R, arg, theme) { Runestone.carving(g, theme, R * 0.9); },
  // Festival collectible badge (arg: its emoji), at the orb's upper right: a
  // black disc ringed in foil, the collectible struck in foil.
  token(g, R, glyph, theme) {
    const x = R * 0.58, y = -R * 0.58, r = R * 0.46;
    g.fillStyle = jetOf(theme);
    g.beginPath(); g.arc(x, y, r + R * 0.06, 0, Math.PI * 2); g.fill();
    g.fillStyle = theme.ui.card;
    g.strokeStyle = theme.ui.foil;
    g.lineWidth = R * 0.07;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
    inkText(g, glyph, x, y + R * 0.03, R * 0.56, theme.ui.foil);
  },
  // A great collectible: a bigger badge in the seal colour, ringed twice.
  tokenGreat(g, R, glyph, theme) {
    const x = R * 0.6, y = -R * 0.6, r = R * 0.56;
    g.fillStyle = jetOf(theme);
    g.beginPath(); g.arc(x, y, r + R * 0.08, 0, Math.PI * 2); g.fill();
    g.fillStyle = theme.ui.seal;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = theme.ui.foil;
    g.lineWidth = R * 0.1;
    g.beginPath(); g.arc(x, y, r - R * 0.02, 0, Math.PI * 2); g.stroke();
    g.lineWidth = R * 0.035;
    g.beginPath(); g.arc(x, y, r - R * 0.13, 0, Math.PI * 2); g.stroke();
    inkText(g, glyph, x, y + R * 0.03, R * 0.6, theme.ui.foil);
  },
  // Hex orbs: the lids, lashes and shine around the eye, open by arg
  // sixteenths ('16' wide open, '12' the cursed orb's glare; a blink passes
  // through the rest). The orb itself is drawn live, turned toward the
  // launcher (Game.drawEye).
  lids(g, R, arg, theme) {
    Eye.lids(g, theme, R * 0.9, Number(arg) / 16);
  },
  // Hourglass orbs: the stone that has taken the orb so far, with its spores,
  // shine and tablet (arg 'colour.casts', e.g. '3.6'). Drawn over the orb.
  blight(g, R, arg, theme) {
    const [color, left] = arg.split('.').map(Number);
    Blight.paint(g, theme, left, Infinity, R * 0.9, Blight.art(g, theme, color, R));
  },
  // The blight's parts that never change, for the moments its stone spreads
  // and it is drawn live: the stone over the whole orb, an orb's glyph as
  // the stone keeps it (arg colour), the shine, and the tablet's face (arg
  // 'u' when the count is urgent).
  stoneSkin(g, R, arg, theme) {
    Blight.skin(g, theme, R * 0.9);
  },
  paleGlyph(g, R, color, theme) {
    Blight.paleGlyph(g, theme, Number(color), R);
  },
  blightShine(g, R, arg, theme) {
    Blight.shine(g, theme, R * 0.9);
  },
  blightPlate(g, R, arg, theme) {
    Blight.plate(g, theme, R * 0.9, arg === 'u');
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
    const pad = Math.ceil(r * (WIDE_SPRITES.has(key.split(':')[0]) ? 0.34 : 0.25));
    const size = (r + pad) * 2;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const g = cv.getContext('2d');
    const cx = size / 2, cy = size / 2;

    const [name, arg] = key.split(':');
    if (OVERLAYS[name]) {
      g.translate(cx, cy);
      g.scale(r / GRID.R, r / GRID.R);
      OVERLAYS[name](g, GRID.R, arg, theme);
      return { canvas: cv };
    }

    // Orbs are lacquered spheres lit from the upper left: colour falling into
    // shadow, a hard white highlight (a crisp shape, never a glow) and light
    // catching the far edge in the orb's own colour, which gives each one its
    // outline without a ring. The glyph is printed in ink.
    const R = r * 0.9;
    const jet = jetOf(theme);
    const lx = cx - R * 0.38, ly = cy - R * 0.42; // where the light falls
    const rgba = (hex, a) => `rgba(${hexRgb(hex).join(',')},${a})`;
    const highlight = () => {
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.beginPath(); g.ellipse(cx - R * 0.4, cy - R * 0.5, R * 0.24, R * 0.12, -0.7, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx - R * 0.1, cy - R * 0.7, R * 0.055, 0, Math.PI * 2); g.fill();
    };
    // `fill` is a colour, or a gradient already made (the prism's) with
    // `base` standing in for it in the rim light.
    const lacquer = (fill, base = fill) => {
      g.save();
      g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.clip();
      if (typeof fill === 'string') {
        const grad = g.createRadialGradient(lx, ly, R * 0.04, cx + R * 0.1, cy + R * 0.1, R * 1.45);
        grad.addColorStop(0, mixHex(fill, '#ffffff', 0.5));
        grad.addColorStop(0.3, fill);
        grad.addColorStop(0.78, mixHex(fill, '#000000', 0.38));
        grad.addColorStop(1, mixHex(fill, '#000000', 0.7));
        g.fillStyle = grad;
        g.fillRect(cx - R, cy - R, R * 2, R * 2);
      } else {
        g.fillStyle = fill;
        g.fillRect(cx - R, cy - R, R * 2, R * 2);
        const shade = g.createRadialGradient(lx, ly, R * 0.04, cx + R * 0.1, cy + R * 0.1, R * 1.45);
        shade.addColorStop(0, 'rgba(255,255,255,0.45)');
        shade.addColorStop(0.3, 'rgba(255,255,255,0)');
        shade.addColorStop(0.78, 'rgba(0,0,0,0.35)');
        shade.addColorStop(1, 'rgba(0,0,0,0.65)');
        g.fillStyle = shade;
        g.fillRect(cx - R, cy - R, R * 2, R * 2);
      }
      // The rim light: a crescent along the lower right, fading in from the side.
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.arc(cx - R * 0.09, cy - R * 0.11, R * 0.95, 0, Math.PI * 2, true);
      const rim = g.createLinearGradient(cx - R * 0.5, cy - R * 0.6, cx + R * 0.7, cy + R * 0.75);
      rim.addColorStop(0, rgba(mixHex(base, '#ffffff', 0.45), 0));
      rim.addColorStop(0.55, rgba(mixHex(base, '#ffffff', 0.45), 0.2));
      rim.addColorStop(1, rgba(mixHex(base, '#ffffff', 0.5), 0.95));
      g.fillStyle = rim;
      g.fill('evenodd');
      highlight();
      g.restore();
    };
    // A glyph in ink: text symbols in the symbol font, emoji as silhouettes.
    // `fill` is the orb's colour: an emoji's light parts print in a pale tint of it.
    const glyph = (text, color = jet, scale = 1, emoji = theme.emoji, fill = null) => {
      if (emoji) inkText(g, text, cx, cy + r * 0.04, r * 0.9 * scale, color, { light: fill && mixHex(fill, '#ffffff', 0.62) });
      else inkText(g, text, cx, cy + r * 0.05, r * scale, color, { font: SYMBOL_FONT });
    };
    // A small four-pointed star; `w` is how thick its waist is.
    const spark = (x, y, s, color, w = 0.25) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(x, y - s); g.lineTo(x + s * w, y - s * w); g.lineTo(x + s, y); g.lineTo(x + s * w, y + s * w);
      g.lineTo(x, y + s); g.lineTo(x - s * w, y + s * w); g.lineTo(x - s, y); g.lineTo(x - s * w, y - s * w);
      g.closePath(); g.fill();
    };

    if (/^c\d+$/.test(key)) { // colour orbs: c0..c6 (not 'comet')
      const o = theme.orbs[Number(key.slice(1))];
      lacquer(o.fill);
      glyph(o.glyph, jet, 1, theme.emoji, o.fill);
    } else if (key === 'spirit') {
      // A familiar keeps its own colours: the one living thing on the card.
      lacquer(theme.spirit.fill);
      Familiars.draw(g, theme.spirit.icon, cx, cy + r * 0.03, r * 1.66);
    } else if (key === 'prism') {
      // The Prism Orb, as its icon: a rainbow orb carrying a foil prism, its
      // far face in the seal colour.
      g.save();
      const cg = g.createConicGradient ? g.createConicGradient(0, cx, cy) : null;
      if (cg) ['#ff4f6d', '#ffb627', '#ffe066', '#3fe0a0', '#58b8ff', '#9a63ff', '#ff7fd1', '#ff4f6d'].forEach((c, i, a) => cg.addColorStop(i / (a.length - 1), c));
      lacquer(cg || '#ff7fd1', '#ff7fd1');
      g.restore();
      const tri = (half) => {
        g.beginPath();
        g.moveTo(cx, cy - R * 0.52);
        g.lineTo(cx + R * 0.52, cy + R * 0.38);
        g.lineTo(half ? cx : cx - R * 0.52, cy + R * 0.38);
        g.closePath();
      };
      g.lineJoin = 'round';
      tri(false); g.fillStyle = theme.ui.foil; g.fill();
      tri(true); g.fillStyle = theme.ui.seal; g.fill();
      tri(false); g.strokeStyle = jet; g.lineWidth = R * 0.09; g.stroke();
    } else if (key === 'bomb') {
      // The Moon Bomb: an eclipse. A black moon in a corona of foil spikes,
      // its outline and colour unlike any orb's, so it is never taken for one.
      const n = 16;
      g.fillStyle = theme.ui.foil;
      g.strokeStyle = jet;
      g.lineWidth = r * 0.04;
      g.lineJoin = 'round';
      g.beginPath();
      for (let i = 0; i < n * 2; i++) {
        const a = (i * Math.PI) / n - Math.PI / 2, rad = i % 2 ? R * 0.74 : i % 4 ? R * 1.08 : R * 1.3;
        g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
      }
      g.closePath(); g.fill(); g.stroke();
      const moon = g.createRadialGradient(cx - R * 0.25, cy - R * 0.28, R * 0.05, cx, cy, R * 0.8);
      moon.addColorStop(0, '#3a3242');
      moon.addColorStop(1, '#040306');
      g.fillStyle = moon;
      g.beginPath(); g.arc(cx, cy, R * 0.78, 0, Math.PI * 2); g.fill();
      g.strokeStyle = theme.ui.seal;
      g.lineWidth = r * 0.06;
      g.beginPath(); g.arc(cx, cy, R * 0.7, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = theme.ui.foil;
      g.lineWidth = r * 0.05;
      g.beginPath(); g.arc(cx, cy, R * 0.79, 0, Math.PI * 2); g.stroke();
      // The bead of light at the moon's edge.
      spark(cx - R * 0.56, cy - R * 0.56, r * 0.34, '#ffffff', 0.18);
    } else if (key === 'comet') {
      // The Comet's ball, as its icon: the seal colour, lit from within. The
      // game draws its streaks and the cuts on its leading edge as it flies
      // (Game.drawComet), since they turn with it.
      lacquer(theme.ui.seal);
      const core = g.createRadialGradient(cx, cy, 0, cx, cy, R * 0.85);
      core.addColorStop(0, 'rgba(255,233,176,0.85)');
      core.addColorStop(1, rgba(theme.ui.foil, 0));
      g.fillStyle = core;
      g.beginPath(); g.arc(cx, cy, R * 0.85, 0, Math.PI * 2); g.fill();
    } else if (key === 'star') {
      // Gilded orbs: a broad foil ring and a star at the shoulder.
      g.strokeStyle = theme.ui.foil;
      g.lineWidth = r * 0.14;
      g.beginPath(); g.arc(cx, cy, R * 1.02, 0, Math.PI * 2); g.stroke();
      spark(cx + R * 0.72, cy - R * 0.72, r * 0.36, jet);
      spark(cx + R * 0.72, cy - R * 0.72, r * 0.28, theme.ui.foil);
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
    g.lineWidth = 1.6;
    g.globalAlpha = glow;
    g.beginPath();
    c.lines.forEach(([a, b], i) => {
      const k = U.clamp(draw * total - i, 0, 1);
      if (k <= 0) return;
      const [x1, y1] = P(c.stars[a]), [x2, y2] = P(c.stars[b]);
      g.moveTo(x1, y1);
      g.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k);
    });
    g.stroke();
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

// ---------- Hex and hourglass orbs ----------
// A hex orb is an eye: the orb seen between lids of the deck's dark lacquer,
// lined and lashed in its foil. Game.drawEye turns the orb to look at the
// launcher and blinks it. `r` is the orb's radius; `open` 1 is wide open.
const Eye = {
  CURSED: 0.75, // the cursed orb glares, its lids part shut
  almond(g, r, open, fresh = true) {
    const top = r * 1.22 * open, bot = r * 1.1 * open;
    if (fresh) g.beginPath();
    g.moveTo(-r * 1.02, 0); g.quadraticCurveTo(0, -top, r * 1.02, 0); g.quadraticCurveTo(0, bot, -r * 1.02, 0); g.closePath();
  },
  // Everything but the orb, centred on 0,0: the upper lid's shadow on the
  // eye, the lids, their lines and lashes, and the sphere's shine.
  // The lids' colour in a deck: its dark lacquer tinted with its seal, unless
  // the deck names its own (theme.lid) because that one is lost in its sky.
  lidOf: theme => theme.lid || Lacquer.mix(theme.ui.card2, theme.ui.seal, 0.4),
  // The lid lines and lashes: the deck's foil, or jet on lids too light for
  // foil to show on.
  inkOf(theme, lid) {
    const lum = hex => { const [r, g, b] = hexRgb(hex).map(v => v / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    return Math.abs(lum(theme.ui.foil) - lum(lid)) >= Math.abs(lum(jetOf(theme)) - lum(lid)) ? theme.ui.foil : jetOf(theme);
  },
  lids(g, theme, r, open) {
    const L = Lacquer, P = L.pal(theme), lid = Eye.lidOf(theme), ink = Eye.inkOf(theme, lid);
    const top = r * 1.22 * open, bot = r * 1.1 * open;
    g.save();
    g.beginPath(); g.arc(0, 0, r, 0, L.TAU); g.clip();
    Eye.almond(g, r, open); g.clip();
    const sh = g.createLinearGradient(0, -top * 0.5, 0, 0);
    sh.addColorStop(0, L.rgba(P.jet, 0.5)); sh.addColorStop(1, L.rgba(P.jet, 0));
    g.fillStyle = sh; g.fillRect(-r, -r, r * 2, r);
    g.restore();
    g.save();
    g.beginPath(); g.arc(0, 0, r, 0, L.TAU); Eye.almond(g, r, open, false); g.clip('evenodd');
    L.sphere(g, 0, 0, r, r, lid);
    g.restore();
    g.lineCap = 'round'; g.lineJoin = 'round';
    const upper = () => { g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(0, -top, r, 0); };
    const lower = () => { g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(0, bot, r, 0); };
    g.strokeStyle = L.rgba(P.jet, 0.95); g.lineWidth = r * 0.12; upper(); g.stroke();
    g.strokeStyle = ink; g.lineWidth = r * 0.05; upper(); g.stroke();
    g.strokeStyle = L.rgba(P.jet, 0.9); g.lineWidth = r * 0.08; lower(); g.stroke();
    g.strokeStyle = L.rgba(ink, 0.8); g.lineWidth = r * 0.03; lower(); g.stroke();
    // Five lashes fanning up from the upper lid, four shorter ones down.
    g.strokeStyle = ink; g.lineWidth = r * 0.05;
    for (let i = 0; i < 5; i++) {
      const u = 0.2 + i * 0.15, x = (u * 2 - 1) * r, y = -2 * u * (1 - u) * top - 0.02 * r - r * 0.05;
      const a = -Math.PI / 2 + (u - 0.5) * 1.6;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.18, y + Math.sin(a) * r * 0.18); g.stroke();
    }
    g.lineWidth = r * 0.042;
    for (let i = 0; i < 4; i++) {
      const u = 0.26 + i * 0.16, x = (u * 2 - 1) * r, y = 2 * u * (1 - u) * bot + 0.02 * r + r * 0.035;
      const a = Math.PI / 2 - (u - 0.5) * 1.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * r * 0.13, y + Math.sin(a) * r * 0.13); g.stroke();
    }
    L.rimLight(g, 0, 0, r, r, lid, 0.7);
    L.gloss(g, 0, 0, r, 0.85);
  },
  // How open an eye is, in sixteenths, as its lids are cached: wide open or
  // the cursed orb's glare, closing as it blinks.
  level(cursed, blink) {
    return Math.max(2, Math.round((cursed ? Eye.CURSED : 1) * (1 - 0.85 * blink) * 16));
  },
  // How shut the eye is at time t, 0 to 1: a quick blink every few seconds.
  blink(t, seed) {
    const k = (((t * 0.3 + seed) % 1) + 1) % 1;
    return k < 0.05 ? Math.sin((k / 0.05) * Math.PI) : 0;
  },
};

// An hourglass orb is consumed by stone a step each cast: lichen-like patches
// spreading from low on the right, spores landing ahead of them. Where the
// stone has the glyph it stays, pale in the orb's own colour, so the orb can
// still be matched; the count is carved on a stone tablet. `left` is casts to
// go, `since` seconds since the last tick (the stone spreads over 0.4 s).
const Blight = {
  SEED: [0.66, 0.64],
  TICK: 0.4,
  // The patches, in orb radii: each starts growing at p0 (how far consumed).
  PATCHES: (() => {
    let s = 11;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const out = [{ x: 0.66, y: 0.64, r: 0.42 }];
    for (let i = 0; i < 34; i++) { const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * 1.02; out.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.2 + rnd() * 0.16 }); }
    out.forEach(b => { b.d = Math.hypot(b.x - 0.66, b.y - 0.64); });
    const far = Math.max(...out.map(b => b.d));
    out.forEach(b => { b.p0 = (b.d / far) * 0.98; });
    return out;
  })(),
  // Specks in the stone, fixed so they never crawl.
  SPECKS: Array.from({ length: 30 }, (_, i) => { const a = i * 2.39996, d = Math.sqrt((i * 0.618034) % 1) * 0.97; return [Math.cos(a) * d, Math.sin(a) * d, i % 3]; }),
  ease: k => k * k * (3 - 2 * k),
  // How far it is consumed, 0 to 1, easing in over the tick.
  progress(left, since) {
    const n = HOURGLASS_CASTS, gone = n - left;
    return left < n && since < Blight.TICK ? (gone - 1 + Blight.ease(since / Blight.TICK)) / n : gone / n;
  },
  // How much shows as stone: 72% at one cast left, so the colour still reads.
  vis: p => (p <= 7 / 8 ? (0.72 * p) / (7 / 8) : 0.72 + (p - 7 / 8) * 8 * 0.28),
  // The patches grown so far, at radius r.
  grown(left, since, r) {
    const v = Blight.vis(Blight.progress(left, since));
    const live = [];
    for (const b of Blight.PATCHES) {
      const rr = b.r * r * Blight.ease(Math.max(0, Math.min(1, (v - b.p0) / 0.2)));
      if (rr > r * 0.03) live.push({ x: b.x * r, y: b.y * r, rr });
    }
    if (v > 0.74) live.push({ x: Blight.SEED[0] * 0.4 * r, y: Blight.SEED[1] * 0.4 * r, rr: r * 1.6 * Blight.ease((v - 0.74) / 0.26) });
    return { v, live };
  },
  union(g, live, grow) {
    g.beginPath();
    for (const b of live) { g.moveTo(b.x + b.rr + grow, b.y); g.arc(b.x, b.y, b.rr + grow, 0, Math.PI * 2); }
  },
  // The stone, its glyph and spores, the shine and the tablet, over the orb.
  // `art` paints the parts that never change (Blight.art): straight onto a
  // sprite, or from sprites of their own while the stone spreads.
  paint(g, theme, left, since, r, art) {
    const L = Lacquer, P = L.pal(theme), stone = theme.stone.fill, { v, live } = Blight.grown(left, since, r);
    if (live.length) {
      g.save();
      g.beginPath(); g.arc(0, 0, r, 0, L.TAU); g.clip();
      g.fillStyle = L.rgba(P.jet, 0.92); Blight.union(g, live, r * 0.065); g.fill();
      g.fillStyle = L.mix(stone, '#ffffff', 0.45); Blight.union(g, live, r * 0.025); g.fill();
      g.save(); Blight.union(g, live, 0); g.clip(); art.skin(); art.glyph(); g.restore();
      // Spores: the next patches, starting as specks just ahead of the stone.
      for (const b of Blight.PATCHES) {
        const ahead = b.p0 - v;
        if (ahead <= 0 || ahead > 0.14) continue;
        const sr = r * 0.075 * (1 - ahead / 0.14) + r * 0.02;
        g.fillStyle = L.rgba(P.jet, 0.9); g.beginPath(); g.arc(b.x * r, b.y * r, sr + r * 0.03, 0, L.TAU); g.fill();
        g.fillStyle = L.mix(stone, '#ffffff', 0.2); g.beginPath(); g.arc(b.x * r, b.y * r, sr, 0, L.TAU); g.fill();
      }
      g.restore();
    }
    art.shine();
    if (left > 0) { art.plate(left <= 2); Blight.count(g, theme, left, since, r); }
  },
  // Painters for the parts that never change, straight onto `g`. `R` is
  // GRID.R, as the orbs' glyphs are sized.
  art(g, theme, color, R) {
    const r = R * 0.9;
    return {
      skin: () => Blight.skin(g, theme, r), glyph: () => Blight.paleGlyph(g, theme, color, R),
      shine: () => Blight.shine(g, theme, r), plate: urgent => Blight.plate(g, theme, r, urgent),
    };
  },
  // The stone's rim light and the sphere's shine, over all of it.
  shine(g, theme, r) {
    Lacquer.rimLight(g, 0, 0, r, r, theme.stone.fill, 0.3);
    Lacquer.gloss(g, 0, 0, r, 0.9);
  },
  // With two casts or fewer, the spreading edge glows in the deck's danger
  // colour, throbbing (drawn live, between the orb and the stone).
  glow(g, theme, left, since, r, t) {
    const { live } = Blight.grown(left, since, r);
    if (!live.length) return;
    g.save();
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.clip();
    g.globalAlpha *= 0.65 * (0.5 + 0.5 * Math.sin(t * 8));
    g.fillStyle = theme.ui.danger;
    Blight.union(g, live, r * 0.14); g.fill();
    g.restore();
  },
  // The tablet the count is carved on, low on the left: stone, ringed in
  // foil, or in danger red at two casts or fewer.
  plate(g, theme, r, urgent) {
    const L = Lacquer, P = L.pal(theme), x = -r * 0.6, y = r * 0.6, tr = r * 0.42;
    g.fillStyle = P.jet; g.beginPath(); g.arc(x, y, tr + r * 0.06, 0, L.TAU); g.fill();
    L.sphere(g, x, y, tr, tr, theme.stone.fill);
    g.strokeStyle = urgent ? theme.ui.danger : P.foil; g.lineWidth = r * 0.07; g.beginPath(); g.arc(x, y, tr, 0, L.TAU); g.stroke();
  },
  // The count on the tablet. On a tick the old count folds away and the new
  // one unfolds.
  count(g, theme, left, since, r) {
    const P = Lacquer.pal(theme), x = -r * 0.6, y = r * 0.61, px = r * 0.5, k = Math.max(0, Math.min(1, since / 0.35));
    const ink = left <= 2 ? Lacquer.mix(theme.ui.danger, '#ffffff', 0.25) : P.foil;
    if (k < 0.5) Blight.numeral(g, left + 1, x, y, px, ink, P.jet, 1 - k * 2);
    else Blight.numeral(g, left, x, y, px, ink, P.jet, k * 2 - 1);
  },
  numeral(g, n, x, y, px, color, jet, sy) {
    g.save();
    g.translate(x, y); g.scale(1, Math.max(0.001, sy));
    g.font = `900 ${px.toFixed(2)}px Nunito, system-ui, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.strokeStyle = Lacquer.rgba(jet, 0.9); g.lineWidth = px * 0.2;
    g.strokeText(String(n), 0, px * 0.05);
    g.fillStyle = color; g.fillText(String(n), 0, px * 0.05);
    g.restore();
  },
  // The stone's lacquer and specks, over the whole orb.
  skin(g, theme, r) {
    const stone = theme.stone.fill, light = Lacquer.rgba(mixHex(stone, '#ffffff', 0.35), 0.5), dark = Lacquer.rgba(mixHex(stone, '#000000', 0.4), 0.55);
    Lacquer.sphere(g, 0, 0, r, r, stone);
    for (const [x, y, k] of Blight.SPECKS) { g.fillStyle = k ? light : dark; g.beginPath(); g.arc(x * r, y * r, r * (k ? 0.025 : 0.035), 0, Math.PI * 2); g.fill(); }
  },
  // The orb's glyph as the stone keeps it: pale, in the orb's own colour,
  // outlined in ink. `R` is GRID.R, as the orbs' glyphs are sized.
  paleGlyph(g, theme, color, R) {
    const o = theme.orbs[color], jet = jetOf(theme);
    if (!o) return;
    if (theme.emoji) { inkText(g, o.glyph, 0, R * 0.04, R * 0.9, jet, { light: mixHex(o.fill, '#ffffff', 0.62) }); return; }
    g.font = `bold ${R}px ${SYMBOL_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.strokeStyle = jet; g.lineWidth = R * 0.16;
    g.strokeText(o.glyph, 0, R * 0.05);
    g.fillStyle = mixHex(o.fill, '#ffffff', 0.35); g.fillText(o.glyph, 0, R * 0.05);
  },
};

// ---- Shifting orbs and tombstones ----

// A shifting orb shows the colour it takes next in a bubble at its lower
// left: a small orb on a jet disc, ringed in the deck's foil, with a foil
// arrowhead on the ring pointing into the orb. Each cast the bubble swells
// into the orb and the colour after that pops into a fresh bubble.
// Game.drawShift draws it live, from the colour orbs' own sprites. `r` is a
// full orb's radius; `k` how far the bubble has grown (0 to 1, a little past
// 1 as it overshoots).
const Shifter = {
  AT: 0.74, // the bubble's centre: this many orb radii left of and below the orb's
  SIZE: 0.4, // the bubble's orb, against a full one
  SWELL: 0.5, // seconds the bubble takes to swell into the orb
  POP: [0.3, 0.25], // the fresh bubble pops in this far into the swell, taking this long
  ease: k => k * k * (3 - 2 * k),
  backOut: k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); },
  // How far the bubble has grown, `since` seconds after a shift.
  grown(since) {
    const [a, d] = Shifter.POP;
    return since < a ? 0 : since < a + d ? Shifter.backOut((since - a) / d) : 1;
  },
  // The jet disc behind the bubble's orb...
  back(g, theme, x, y, r, k) {
    g.fillStyle = jetOf(theme);
    g.beginPath(); g.arc(x, y, r * Shifter.SIZE * k + r * 0.08, 0, Math.PI * 2); g.fill();
  },
  // ...and the foil ring and arrowhead over it (`rot` turns the arrowhead
  // with a tumbling orb).
  front(g, theme, x, y, r, k, rot = 0) {
    const b = r * Shifter.SIZE * k, foil = theme.ui.foil, a = -Math.PI / 4 + rot, h = r * 0.15 * k;
    g.strokeStyle = foil; g.lineWidth = r * 0.05;
    g.beginPath(); g.arc(x, y, b + r * 0.025, 0, Math.PI * 2); g.stroke();
    g.save();
    g.translate(x + Math.cos(a) * (b + r * 0.06), y + Math.sin(a) * (b + r * 0.06)); g.rotate(a);
    g.beginPath(); g.moveTo(h * 1.1, 0); g.lineTo(-h * 0.3, -h * 0.75); g.lineTo(-h * 0.3, h * 0.75); g.closePath();
    g.strokeStyle = jetOf(theme); g.lineWidth = r * 0.06; g.lineJoin = 'round'; g.stroke();
    g.fillStyle = foil; g.fill();
    g.restore();
  },
};

// Tombstone: a rough standing stone in the deck's stone colour, ringed in
// jet and lit from the upper left, its right-hand face in shadow, lichen low
// down and grass at its foot. The deck's own mark (never one of its orb
// glyphs) is carved in it, laid in foil, and glows faintly in the seal
// colour; Game.drawStone breathes the glow between the stone and the
// carving. Board units; `r` is an orb's radius.
const Runestone = {
  SHAPE: [[-0.5, 0.95], [-0.67, 0.22], [-0.57, -0.6], [-0.24, -1.1], [0.32, -1.0], [0.6, -0.5], [0.67, 0.28], [0.53, 0.95]],
  MARK: [-0.02, -0.12, 0.36], // where the mark is carved, and its half-width, in orb radii
  GLOW: 0.35, // the glow at its brightest
  // Each deck's mark, as strokes and shapes on a unit square: l a line (w
  // its width), f a filled shape, c a circle and e an ellipse (filled, or
  // ringed when they have a width). A `cut` part is carved into the foil,
  // a `col: 'seal'` part laid in the seal colour.
  MARKS: (() => {
    const L = (w, ...pts) => ({ t: 'l', w, pts });
    const F = (...pts) => ({ t: 'f', pts });
    const C = (x, y, r, w) => ({ t: 'c', x, y, r, w });
    const E = (x, y, rx, ry, rot, w) => ({ t: 'e', x, y, rx, ry, rot, w });
    const cut = p => ({ ...p, cut: true });
    const quad = (a, c, b, n = 12) => Array.from({ length: n + 1 }, (_, k) => {
      const u = k / n, v = 1 - u;
      return [v * v * a[0] + 2 * v * u * c[0] + u * u * b[0], v * v * a[1] + 2 * v * u * c[1] + u * u * b[1]];
    });
    const arcPts = (cx, cy, r, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, k) => { const a = a0 + (a1 - a0) * (k / n); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
    const turn = (pts, a, dx = 0, dy = 0) => pts.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a) + dx, x * Math.sin(a) + y * Math.cos(a) + dy]);
    const mirror = p => ({ ...p, pts: p.pts && p.pts.map(([x, y]) => [-x, y]), x: p.x != null ? -p.x : p.x, rot: p.rot != null ? -p.rot : p.rot });
    // A holly leaf from 0,0 along +x: three spikes a side.
    const leaf = (len, wid) => {
      const top = [[0, 0]];
      for (let j = 1; j <= 5; j++) {
        const x = (len * j) / 6, env = Math.pow(Math.sin((Math.PI * j) / 6), 0.6);
        top.push(j % 2 ? [x + len * 0.05, -wid * env * 1.3] : [x, -wid * env * 0.5]);
      }
      top.push([len, 0]);
      return top.concat(top.slice(1, -1).reverse().map(([x, y]) => [x, -y]));
    };
    const holly = () => {
      const out = [];
      for (const a of [Math.PI - 0.42, 0.42]) {
        out.push(F(...turn(leaf(1.02, 0.3), a, 0, 0.02)));
        out.push(cut(L(0.07, ...turn([[0.08, 0], [0.8, 0]], a, 0, 0.02))));
      }
      out.push({ ...C(-0.21, -0.2, 0.2), col: 'seal' }, { ...C(0.21, -0.2, 0.2), col: 'seal' }, { ...C(0, -0.52, 0.2), col: 'seal' });
      return out.map(p => ({ ...p, pts: p.pts && p.pts.map(([x, y]) => [x, y + 0.2]), y: p.y != null ? p.y + 0.2 : p.y }));
    };
    const loops = () => [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6].map(a => {
      const tip = [Math.cos(a) * 0.95, Math.sin(a) * 0.95], m = [tip[0] / 2, tip[1] / 2], p = [-Math.sin(a) * 0.62, Math.cos(a) * 0.62];
      return L(0.13, ...quad([0, 0], [m[0] + p[0], m[1] + p[1]], tip), ...quad(tip, [m[0] - p[0], m[1] - p[1]], [0, 0]).slice(1));
    });
    const sword = [L(0.16, [-0.62, 0.62], [0.8, -0.8]), L(0.14, [-0.63, 0.21], [-0.21, 0.63]), C(-0.74, 0.74, 0.12)];
    const pattee = [[-0.5, -1], [0.5, -1], [0.17, -0.17], [1, -0.5], [1, 0.5], [0.17, 0.17], [0.5, 1], [-0.5, 1], [-0.17, 0.17], [-1, 0.5], [-1, -0.5], [-0.17, -0.17]];
    const pan = s => [L(0.06, [s * 0.82, -0.52], [s * 1.0, 0.08]), L(0.06, [s * 0.82, -0.52], [s * 0.64, 0.08]), L(0.12, ...arcPts(s * 0.82, 0.08, 0.24, 0, Math.PI))];
    // A sheaf tied at the waist: stalks splay below, plump heads above.
    const sheaf = () => {
      const out = [], Y = 0.24;
      for (const x of [-0.36, 0, 0.36]) out.push(L(0.09, [x * 0.15, Y], [x, 0.98]));
      for (const [x, y] of [[-0.6, -0.72], [0, -0.92], [0.6, -0.72]]) {
        const a = Math.atan2(y - Y, x) + Math.PI / 2, hx = x * 0.78, hy = Y + (y - Y) * 0.78;
        out.push(L(0.09, [x * 0.1, Y], [hx, hy]));
        out.push(E(hx, hy, 0.17, 0.36, a));
        for (const k of [-0.12, 0.08]) {
          const cx = hx + Math.sin(a) * k * -1, cy = hy + Math.cos(a) * k;
          out.push(cut(L(0.05, [cx - Math.cos(a) * 0.12 + Math.sin(a) * 0.06, cy - Math.sin(a) * 0.12 - Math.cos(a) * 0.06], [cx, cy], [cx + Math.cos(a) * 0.12 + Math.sin(a) * 0.06, cy + Math.sin(a) * 0.12 - Math.cos(a) * 0.06])));
        }
      }
      out.push(L(0.2, [-0.3, Y], [0.3, Y]));
      return out;
    };
    return {
      zodiac: [L(0.27, [0, -1], [0, 1]), L(0.27, [-0.58, -0.36], [0.58, -0.36])], // a cross
      haunted: [F([-0.32, -1], [0.32, -1], [0.6, -0.42], [0.34, 1], [-0.34, 1], [-0.6, -0.42]), cut(L(0.13, [0, -0.64], [0, 0.32])), cut(L(0.13, [-0.25, -0.36], [0.25, -0.36]))], // a coffin
      tarot: [...sword, ...sword.map(mirror)], // crossed swords
      bloodmoon: [F(...pattee.map(([x, y]) => [x * 0.9, y * 0.9]))], // a cross pattée
      yule: holly(),
      imbolc: [L(0.2, [0.1, 0.3], [0.1, -1]), L(0.2, [-0.3, 0.1], [1, 0.1]), L(0.2, [-0.1, -0.3], [-0.1, 1]), L(0.2, [0.3, -0.1], [-1, -0.1]), L(0.1, [-0.08, -0.8], [0.28, -0.8]), L(0.1, [0.8, -0.08], [0.8, 0.28]), L(0.1, [0.08, 0.8], [-0.28, 0.8]), L(0.1, [-0.8, 0.08], [-0.8, -0.28])], // Brigid's cross
      ostara: [E(0, 0.04, 0.64, 0.88, 0, 0.17), L(0.12, [-0.57, 0.1], [-0.38, -0.1], [-0.19, 0.1], [0, -0.1], [0.19, 0.1], [0.38, -0.1], [0.57, 0.1]), C(0, -0.48, 0.1), C(-0.24, 0.46, 0.09), C(0.24, 0.46, 0.09)], // a painted egg
      beltane: [...loops(), C(0, 0, 0.52, 0.11)], // a Celtic knot
      litha: [C(0, 0, 0.84, 0.17), C(0, 0, 0.2), ...Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 4 + Math.PI / 8; return L(0.12, [Math.cos(a) * 0.2, Math.sin(a) * 0.2], [Math.cos(a) * 0.8, Math.sin(a) * 0.8]); })], // a sun wheel
      lughnasadh: sheaf(), // a wheat sheaf
      mabon: [L(0.13, [0, -0.7], [0, 0.84]), L(0.15, [-0.42, 0.88], [0.42, 0.88]), L(0.12, [-0.82, -0.52], [0.82, -0.52]), C(0, -0.8, 0.12), ...pan(-1), ...pan(1)], // balanced scales
      samhain: [L(0.13, [0.42, 0.98], [-0.22, -0.92]), L(0.11, [0.05, 0.38], [0.36, 0.27]), F(...quad([-0.24, -0.94], [0.3, -1.28], [0.98, -0.62]), ...quad([0.98, -0.62], [0.32, -0.98], [-0.16, -0.76]).slice(1))], // a scythe
    };
  })(),
  // Stone's texture: specks, fixed so they never crawl.
  SPECKS: Array.from({ length: 34 }, (_, i) => { const a = i * 2.39996, d = Math.sqrt(((i * 0.618034) % 1)) * 1.05; return [Math.cos(a) * d, Math.sin(a) * d, i % 3]; }),
  markOf: theme => Runestone.MARKS[theme.id] || Runestone.MARKS.zodiac,
  moss: theme => mixHex('#5f8a3e', theme.ui.card2, 0.3),
  trace(g, pts, close) {
    g.beginPath(); pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    if (close) g.closePath();
  },
  // Paints a mark's parts S across, every line and edge `grow` wider: the
  // cut parts or the rest, those `only` lets through.
  paint(g, prims, S, grow, cuts, only = () => true) {
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const p of prims) {
      if (!!p.cut !== cuts || !only(p)) continue;
      const solid = p.w == null;
      if (p.t === 'l') { g.lineWidth = p.w * S + grow; Runestone.trace(g, p.pts.map(([x, y]) => [x * S, y * S])); g.stroke(); continue; }
      if (p.t === 'f') Runestone.trace(g, p.pts.map(([x, y]) => [x * S, y * S]), true);
      else if (p.t === 'c') { g.beginPath(); g.arc(p.x * S, p.y * S, p.r * S, 0, Math.PI * 2); }
      else { g.beginPath(); g.ellipse(p.x * S, p.y * S, p.rx * S, p.ry * S, p.rot || 0, 0, Math.PI * 2); }
      if (p.t === 'f' || solid) { g.fill(); if (grow > 0) { g.lineWidth = grow; g.stroke(); } } else { g.lineWidth = p.w * S + grow; g.stroke(); }
    }
  },
  shape(g, r) { Runestone.trace(g, Runestone.SHAPE.map(([x, y]) => [x * r, y * r]), true); },
  // The stone: ringed in jet, lacquered and speckled, its right face in
  // shadow past a lit ridge, lichen low down.
  body(g, theme, r) {
    const stone = theme.stone.fill, rr = r * 1.05, cx = -r * 0.05, cy = -r * 0.1;
    g.lineJoin = 'round';
    g.strokeStyle = jetOf(theme); g.lineWidth = r * 0.15; Runestone.shape(g, r); g.stroke();
    g.save(); Runestone.shape(g, r); g.clip();
    const gr = g.createRadialGradient(cx - rr * 0.38, cy - rr * 0.42, rr * 0.04, cx + rr * 0.1, cy + rr * 0.1, rr * 1.45);
    gr.addColorStop(0, mixHex(stone, '#ffffff', 0.45)); gr.addColorStop(0.3, stone); gr.addColorStop(0.78, mixHex(stone, '#000000', 0.38)); gr.addColorStop(1, mixHex(stone, '#000000', 0.65));
    g.fillStyle = gr; g.fillRect(cx - rr * 1.6, cy - rr * 1.6, rr * 3.2, rr * 3.2);
    for (const [x, y, k] of Runestone.SPECKS) {
      g.fillStyle = Lacquer.rgba(mixHex(stone, k ? '#ffffff' : '#000000', k ? 0.35 : 0.45), 0.5);
      g.beginPath(); g.arc(cx + x * rr, cy + y * rr, r * (k ? 0.025 : 0.035), 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = 'rgba(0,0,0,0.26)';
    Runestone.trace(g, [[-0.24 * r, -1.2 * r], [0.06 * r, r], [r, r], [r, -1.2 * r]], true); g.fill();
    g.strokeStyle = Lacquer.rgba(mixHex(stone, '#ffffff', 0.5), 0.5); g.lineWidth = r * 0.03;
    Runestone.trace(g, [[-0.24 * r, -1.1 * r], [-0.06 * r, -0.2 * r], [0.06 * r, r]]); g.stroke();
    g.fillStyle = Lacquer.rgba(Runestone.moss(theme), 0.8);
    for (const [x, y, d] of [[-0.4, 0.7, 0.09], [-0.3, 0.82, 0.06], [0.36, 0.78, 0.07], [-0.5, 0.5, 0.05], [0.45, 0.6, 0.05]]) { g.beginPath(); g.arc(x * r, y * r, d * r, 0, Math.PI * 2); g.fill(); }
    g.restore();
  },
  // The glow round the mark, in the seal colour, at full strength.
  glow(g, theme, r) {
    const [mx, my, ms] = Runestone.MARK;
    g.save(); g.translate(mx * r, my * r);
    g.fillStyle = g.strokeStyle = theme.ui.seal;
    Runestone.paint(g, Runestone.markOf(theme), ms * r, r * 0.26, false);
    g.restore();
  },
  // The carving: a lit lip, the groove and the foil laid in it (seal parts
  // in the seal colour), the cuts in the foil; then grass at the foot.
  carving(g, theme, r) {
    const [mx, my, ms] = Runestone.MARK, S = ms * r, stone = theme.stone.fill, prims = Runestone.markOf(theme);
    const e = r * 0.075, d = r * 0.03, foil = theme.ui.foil, seal = theme.ui.seal;
    g.save(); g.translate(mx * r, my * r);
    g.translate(d, d); g.fillStyle = g.strokeStyle = mixHex(stone, '#ffffff', 0.4); Runestone.paint(g, prims, S, e, false);
    g.translate(-d, -d); g.fillStyle = g.strokeStyle = mixHex(stone, '#000000', 0.6); Runestone.paint(g, prims, S, e, false);
    const fg = g.createLinearGradient(0, -S, 0, S);
    fg.addColorStop(0, mixHex(foil, '#ffffff', 0.4)); fg.addColorStop(0.5, foil); fg.addColorStop(1, mixHex(foil, '#000000', 0.25));
    g.fillStyle = g.strokeStyle = fg; Runestone.paint(g, prims, S, 0, false, p => !p.col);
    if (prims.some(p => p.col)) {
      const cg = g.createLinearGradient(0, -S, 0, S);
      cg.addColorStop(0, mixHex(seal, '#ffffff', 0.5)); cg.addColorStop(0.6, seal); cg.addColorStop(1, mixHex(seal, '#000000', 0.3));
      g.fillStyle = g.strokeStyle = cg; Runestone.paint(g, prims, S, 0, false, p => p.col);
    }
    g.fillStyle = g.strokeStyle = mixHex(stone, '#000000', 0.55); Runestone.paint(g, prims, S, 0, true);
    g.restore();
    const moss = Runestone.moss(theme), jet = jetOf(theme);
    for (const [x, y, s] of [[-r * 0.42, r * 0.96, 0.9], [r * 0.36, r * 0.96, 0.75]]) {
      const blades = () => {
        g.beginPath();
        for (let k = -2; k <= 2; k++) { g.moveTo(x + k * r * 0.07 * s, y); g.quadraticCurveTo(x + k * r * 0.09 * s, y - r * 0.14 * s, x + k * r * 0.13 * s, y - r * (0.24 - Math.abs(k) * 0.04) * s); }
      };
      g.lineCap = 'round';
      g.strokeStyle = jet; g.lineWidth = r * 0.085 * s; blades(); g.stroke();
      g.strokeStyle = moss; g.lineWidth = r * 0.045 * s; blades(); g.stroke();
    }
  },
};
