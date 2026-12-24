'use strict';
// Drawing helpers for the game's drawn pieces (the Play button's window, the
// Daily Fortune's cards, the Star Map's glass, the win screen's star chart):
// small sums that turn into SVG path data, so each piece is plain markup and
// its look lives in css/style.css. Colours never live here: every drawing
// takes them from the theme's variables.
//
// '@' in a drawing's ids stands for a suffix unique on the page (Art.uniq),
// as in js/icons.js, so the same drawing can be on the page twice.

const Art = (() => {
  const r2 = n => Math.round(n * 100) / 100;
  const rad = d => (d * Math.PI) / 180;
  // A point at radius r from (cx, cy), deg clockwise from straight up.
  const pol = (cx, cy, r, deg) => [r2(cx + r * Math.sin(rad(deg))), r2(cy - r * Math.cos(rad(deg)))];
  // A four-pointed star; w its waist.
  const s4 = (x, y, r, w = r * 0.24) =>
    `M${r2(x)} ${r2(y - r)}L${r2(x + w)} ${r2(y - w)}L${r2(x + r)} ${r2(y)}L${r2(x + w)} ${r2(y + w)}L${r2(x)} ${r2(y + r)}L${r2(x - w)} ${r2(y + w)}L${r2(x - r)} ${r2(y)}L${r2(x - w)} ${r2(y - w)}Z`;
  // A five-pointed star; ri its inner radius.
  const s5 = (x, y, r, ri = r * 0.45, rot = 0) =>
    Array.from({ length: 10 }, (_, i) => `${i ? 'L' : 'M'}${pol(x, y, i % 2 ? ri : r, rot + i * 36).join(' ')}`).join('') + 'Z';
  // A circle as path data, so many can share one path.
  const circ = (cx, cy, r) => `M${r2(cx - r)} ${r2(cy)}a${r2(r)} ${r2(r)} 0 1 0 ${r2(2 * r)} 0a${r2(r)} ${r2(r)} 0 1 0 ${r2(-2 * r)} 0Z`;
  // n spokes about (cx, cy) from r0 out to r1 (every other one to r1b), the first at deg0.
  const spokes = (cx, cy, n, r0, r1, r1b = r1, deg0 = 0) => Array.from({ length: n }, (_, i) => {
    const d = deg0 + (i * 360) / n;
    return `M${pol(cx, cy, r0, d).join(' ')}L${pol(cx, cy, i % 2 ? r1b : r1, d).join(' ')}`;
  }).join('');
  // A small seeded random, so a drawing comes out the same every time.
  const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  // A wobbly closed shape (a drop of wax): n points about (cx, cy), radius r ± amp, smoothed.
  const blob = (cx, cy, r, n, amp, seed) => {
    const rnd = rng(seed);
    const pts = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2, rr = r + (rnd() - 0.5) * 2 * amp;
      return [cx + rr * Math.sin(a), cy - rr * Math.cos(a)];
    });
    let d = `M${r2(pts[0][0])} ${r2(pts[0][1])}`;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += `C${r2(c1[0])} ${r2(c1[1])} ${r2(c2[0])} ${r2(c2[1])} ${r2(p2[0])} ${r2(p2[1])}`;
    }
    return d + 'Z';
  };
  const stops = (color, o0, mid) => `<stop offset="0" style="stop-color:${color};stop-opacity:${o0}"/>`
    + (mid ? `<stop offset="${mid[0]}" style="stop-color:${color};stop-opacity:${mid[1]}"/>` : '')
    + `<stop offset="1" style="stop-color:${color};stop-opacity:0"/>`;
  // Light fading out from (cx, cy) over r; mid: [offset, opacity] on the way.
  const rg = (id, cx, cy, r, color, o0 = 1, mid = null) =>
    `<radialGradient id="${id}@" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}">${stops(color, o0, mid)}</radialGradient>`;
  // The same, fitted to whatever shape it fills.
  const rgo = (id, color, o0 = 1, mid = null) => `<radialGradient id="${id}@">${stops(color, o0, mid)}</radialGradient>`;
  // A linear gradient through [[offset, colour, opacity?], …].
  const lg = (id, x1, y1, x2, y2, list) =>
    `<linearGradient id="${id}@" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">`
    + list.map(([o, c, a = 1]) => `<stop offset="${o}" style="stop-color:${c};stop-opacity:${a}"/>`).join('') + '</linearGradient>';
  // The theme's sky, top to bottom (--sky0-2, set from the theme).
  const sky = (id, y1, y2) => lg(id, 0, y1, 0, y2, [[0, 'var(--sky0)'], [0.55, 'var(--sky1)'], [1, 'var(--sky2)']]);

  // A star for each of a chapter's first nine levels (the tenth is its Full
  // Moon): the constellation's own stars in the order its lines first reach
  // them. A sign with fewer than nine gets small stars halfway along its
  // longest lines. stars: { x, y (0-1), minor }; levels: the star for each level.
  const levelCache = new Map();
  const levelStars = signId => {
    if (levelCache.has(signId)) return levelCache.get(signId);
    const c = CONSTELLATIONS[signId];
    const stars = c.stars.map(([x, y]) => ({ x, y, minor: false }));
    const lines = c.lines.map(l => [...l]);
    const order = [];
    for (const [a, b] of lines) for (const i of [a, b]) if (!order.includes(i)) order.push(i);
    stars.forEach((_, i) => { if (!order.includes(i)) order.push(i); });
    while (order.length < 9) {
      let best = 0, bl = -1;
      lines.forEach(([a, b], i) => { const d = Math.hypot(stars[a].x - stars[b].x, stars[a].y - stars[b].y); if (d > bl) { bl = d; best = i; } });
      const [a, b] = lines[best], m = stars.length;
      stars.push({ x: (stars[a].x + stars[b].x) / 2, y: (stars[a].y + stars[b].y) / 2, minor: true });
      lines.splice(best, 1, [a, m], [m, b]);
      order.splice(Math.min(order.indexOf(a), order.indexOf(b)) + 1, 0, m);
    }
    const out = { stars, lines, levels: order.slice(0, 9) };
    levelCache.set(signId, out);
    return out;
  };

  // The first-win seal: a disc of wax in the theme's seal colour, pressed with
  // a ring and the sunrise, carrying "First win" and "+N stardust".
  const sealDrops = blob(32, 32, 29.5, 14, 2.1, 11);
  const seal = (bonus, cls = '') => `<span class="pb-seal${cls ? ` ${cls}` : ''}" aria-hidden="true"><svg class="pb-wax" viewBox="0 0 64 64">`
    + `<defs>${rg('pbWaxHi', 20, 17, 9, '#fff', 0.3)}<clipPath id="pbWaxClip@"><path d="${sealDrops}"/></clipPath></defs>`
    + `<path class="wxs" d="${sealDrops}" transform="translate(1.2 1.8)"/>`
    + `<path class="wx" d="${sealDrops}"/>`
    + '<circle class="wxp" cx="32" cy="32" r="22.4"/>'
    + '<path class="wxr" d="M15.4 39.6A18.6 18.6 0 0 1 45.8 18.4"/>'
    + '<path class="wxl" d="M48.6 24.4A18.6 18.6 0 0 1 18.2 45.6"/>'
    + `<path class="wxe" d="${Array.from({ length: 16 }, (_, i) => circ(...pol(32, 32, 20.2, i * 22.5 + 11.25), 0.55)).join('')}"/>`
    + '<path class="wxe" d="M27.2 19.6a4.8 4.8 0 0 1 9.6 0Z"/><path class="wxk" d="M25.2 21.2h13.6"/>'
    + '<g clip-path="url(#pbWaxClip@)"><path class="sheen" d="M-6 40L22 -6H32L4 40Z"/></g>'
    + '<ellipse cx="20" cy="17" rx="9" ry="4.5" fill="url(#pbWaxHi@)" transform="rotate(-35 20 17)"/>'
    + `</svg><span class="pb-seal-t"><i>First win</i><b>+${bonus}${Icons.svg('dust')}</b></span></span>`;

  // The twelve signs drawn as strokes on a 24-unit grid, so they print in the
  // theme's foil like the rest of the art instead of depending on a symbol
  // font: an ink stroke under a foil one (.sg-u, .sg-o in css/style.css).
  const GLYPHS = {
    aries: 'M12 21V10.5M12 10.5C12 5.5 10 3.2 7.2 3.4C4.6 3.6 3.4 6 4.2 8.2C4.6 9.3 5.6 9.9 6.6 9.8M12 10.5C12 5.5 14 3.2 16.8 3.4C19.4 3.6 20.6 6 19.8 8.2C19.4 9.3 18.4 9.9 17.4 9.8',
    taurus: 'M12 9.6a5.6 5.6 0 1 0 .01 0ZM3.6 3.4C4.6 7.4 7.8 9.6 12 9.6S19.4 7.4 20.4 3.4',
    gemini: 'M4.4 3.8C9.2 5.6 14.8 5.6 19.6 3.8M4.4 20.2C9.2 18.4 14.8 18.4 19.6 20.2M8.8 5.1V18.9M15.2 5.1V18.9',
    cancer: 'M7.4 9.6a2.6 2.6 0 1 0 .01 0M4.8 9.6C5 6.2 8.4 4.2 12 4.2C15.6 4.2 18.6 5.6 20 8.4M16.6 14.4a2.6 2.6 0 1 0 .01 0M19.2 14.4C19 17.8 15.6 19.8 12 19.8C8.4 19.8 5.4 18.4 4 15.6',
    leo: 'M6.6 13.2a2.8 2.8 0 1 0 .01 0M9.4 16C9.4 12 7.6 10.2 7.6 7.4A3.6 3.6 0 0 1 14.8 7.4C14.8 10.8 11.8 14.2 13 17.4C13.8 19.6 16.6 20.4 18.6 18.6C19.4 17.9 19.8 17 19.8 16',
    virgo: 'M3.2 6.4C4.4 5.4 5.8 6.2 5.8 7.8V18M5.8 8.8C5.8 5.4 10 5.4 10 8.4V18M10 8.8C10 5.4 14.2 5.4 14.2 8.4V15.4C14.2 18.6 15.6 20.6 17.6 20.6M14.2 13.2C15.4 10.4 20 10.2 20 13.4C20 16 17 17.8 14.4 18.2',
    libra: 'M3.4 19.6H20.6M3.4 15.4H8.4C6.8 14.2 6.2 12.8 6.2 11.2A5.8 5.8 0 0 1 17.8 11.2C17.8 12.8 17.2 14.2 15.6 15.4H20.6',
    scorpio: 'M3 6.4C4.2 5.4 5.6 6.2 5.6 7.8V18M5.6 8.8C5.6 5.4 9.8 5.4 9.8 8.4V18M9.8 8.8C9.8 5.4 14 5.4 14 8.4V16.6C14 18.2 14.9 19 16.4 19H20.6M18.2 16.4L20.8 19L18.2 21.6',
    sagittarius: 'M4.2 19.8L19.6 4.4M12.2 4.2H19.8V11.8M6.6 10.6L13.4 17.4',
    capricorn: 'M3.2 6.6C4.6 5.4 6.2 6 6.8 8L9.6 17.6L13 7.6C13.6 5.6 17 5.4 17 8.4V16.6C17 19.2 15.2 20.6 13.4 20.2M17 14.4C17.6 12.4 20.8 12.4 20.8 15C20.8 17.4 18.4 18.4 17 17.2',
    aquarius: 'M3 10.4L6 7.6L9 10.4L12 7.6L15 10.4L18 7.6L21 10.4M3 16.6L6 13.8L9 16.6L12 13.8L15 16.6L18 13.8L21 16.6',
    pisces: 'M6.2 3.4C10 6.8 10 17.2 6.2 20.6M17.8 3.4C14 6.8 14 17.2 17.8 20.6M5 12H19',
  };
  const glyph = (signId, cls = '') => `<svg class="sg${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" aria-hidden="true"><path class="sg-u" d="${GLYPHS[signId]}"/><path class="sg-o" d="${GLYPHS[signId]}"/></svg>`;

  let uid = 0;
  // A drawing's '@'s made unique on the page.
  const uniq = svg => svg.replaceAll('@', `-a${++uid}`);

  // ---- A waxing moon (the Moon Tasks' cards) ----
  // Its lit part, lit on the right, k of its face lit: the terminator is a
  // half-ellipse of x-radius r·|1 - 2k|, which lights exactly k of the disc.
  const lit = (cx, cy, r, k) => {
    k = Math.max(0, Math.min(1, k));
    if (k < 0.004) return `M${r2(cx)} ${r2(cy - r)}Z`;
    if (k > 0.996) return circ(cx, cy, r);
    const rx = Math.max(0.01, r * Math.abs(1 - 2 * k));
    return `M${r2(cx)} ${r2(cy - r)}A${r2(r)} ${r2(r)} 0 0 1 ${r2(cx)} ${r2(cy + r)}A${r2(rx)} ${r2(r)} 0 0 ${k < 0.5 ? 0 : 1} ${r2(cx)} ${r2(cy - r)}Z`;
  };
  const CRATERS = [[-0.34, -0.22, 0.2], [0.26, 0.12, 0.24], [0.02, 0.5, 0.13], [0.42, -0.4, 0.11], [-0.3, 0.38, 0.1], [0.08, -0.5, 0.08]];
  // Its dark disc, its lit part, craters on the lit part, a rim (styled by .mn-* in css/style.css).
  const moon = (cx, cy, r, k) => `<g class="mn"><clipPath id="mnc@"><path d="${lit(cx, cy, r, k)}"/></clipPath>`
    + `<circle class="mn-dk" cx="${cx}" cy="${cy}" r="${r}"/><path class="mn-lt" d="${lit(cx, cy, r, k)}"/>`
    + `<path class="mn-cr" clip-path="url(#mnc@)" d="${CRATERS.map(([x, y, c]) => circ(cx + x * r, cy + y * r, c * r)).join('')}"/><circle class="mn-rim" cx="${cx}" cy="${cy}" r="${r}"/></g>`;

  // A wax seal pressed with n stars (the level card's star scores): the
  // first-win seal's wax (.pb-wax), in a .k-wax wrapper for its colours.
  const waxStars = (n, seed = 11) => {
    const d = blob(32, 32, 29.5, 14, 2.1, seed + n);
    const at = n === 3 ? [[20, 35, -14], [32, 26.5, 0], [44, 35, 14]] : [[24.2, 32.5, -8], [39.8, 32.5, 8]];
    const r = n === 3 ? 7.6 : 8.6;
    return `<svg class="pb-wax" viewBox="0 0 64 64" aria-hidden="true"><defs>${rg('kWaxHi', 20, 17, 9, '#fff', 0.3)}<clipPath id="kWaxClip@"><path d="${d}"/></clipPath></defs>`
      + `<path class="wxs" d="${d}" transform="translate(1.2 1.8)"/><path class="wx" d="${d}"/>`
      + '<circle class="wxp" cx="32" cy="32" r="22.4"/><path class="wxr" d="M15.4 39.6A18.6 18.6 0 0 1 45.8 18.4"/><path class="wxl" d="M48.6 24.4A18.6 18.6 0 0 1 18.2 45.6"/>'
      + at.map(([x, y, rot]) => `<path class="wxe" d="${s5(x + 0.6, y + 1.1, r, r * 0.46, rot)}"/><path class="wxst" d="${s5(x, y, r, r * 0.46, rot)}"/>`).join('')
      + `<g clip-path="url(#kWaxClip@)"><path class="sheen" d="M-6 40L22 -6H32L4 40Z"/></g><ellipse cx="20" cy="17" rx="9" ry="4.5" fill="url(#kWaxHi@)" transform="rotate(-35 20 17)"/></svg>`;
  };

  return { r2, rad, pol, s4, s5, circ, spokes, rng, blob, rg, rgo, lg, sky, levelStars, seal, glyph, uniq, moon, waxStars };
})();

if (typeof module !== 'undefined') module.exports = { Art };
