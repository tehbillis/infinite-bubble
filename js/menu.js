'use strict';
// The home menu's six things for the Curio Shelf, each taken from its screen:
// a celestial globe of the Star Map's gilded glass, the Alchemist's flask over
// its burner, the Eye of Fate on a brass stand, the cauldron with heart
// bubbles, three little tarot cards against the Wheel of the Year, and a
// brass cog. Plain SVG with classes; the colours are CSS variables (the
// paint kit, .m-menu in css/style.css), so every theme prints its own.
// '@' in a drawing stands for an id unique on the page (Art.uniq).
const MenuArt = (() => {
  const { r2, pol, s4, circ, uniq } = Art;

  // The theme in use (its orbs as fills) and every theme, set by setTheme;
  // the sign of the chapter being played, for the globe's constellation.
  const S = { T: null, THEMES: [], sign: 'aries' };
  const flat = t => ({ ...t, orbs: t.orbs.map(o => o.fill || o) });
  const setTheme = (t, all, sign) => { S.T = flat(t); S.THEMES = all.map(flat); S.sign = sign; };

  // ---------- Small parts ----------
  // Orbs lit as the board's (one pair of gradients in each svg: orbDefs).
  const orbDefs = '<radialGradient id="oLit@" cx=".34" cy=".3" r=".55"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
    + '<radialGradient id="oSh@" cx=".38" cy=".36" r=".72"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>';
  const orb = (x, y, r, fill, cls = '') => `<g class="o ${cls}"><circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" style="fill:${fill}"/>`
    + `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" fill="url(#oLit@)"/><circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" fill="url(#oSh@)"/>`
    + `<ellipse cx="${r2(x - r * 0.36)}" cy="${r2(y - r * 0.44)}" rx="${r2(r * 0.32)}" ry="${r2(r * 0.18)}" fill="#fff" opacity=".85" transform="rotate(-28 ${r2(x - r * 0.36)} ${r2(y - r * 0.44)})"/></g>`;
  // A heart, centred at (x, y), s wide (the heart icon's shape).
  const heart = (x, y, s) => {
    const k = s / 17, P = (px, py) => `${r2(x + (px - 12) * k)} ${r2(y + (py - 13) * k)}`;
    return `M${P(12, 20.5)}C${P(8, 18)} ${P(3.5, 14.2)} ${P(3.5, 9.2)}A${r2(4.6 * k)} ${r2(4.6 * k)} 0 0 1 ${P(12, 6.6)}A${r2(4.6 * k)} ${r2(4.6 * k)} 0 0 1 ${P(20.5, 9.2)}C${P(20.5, 14.2)} ${P(16, 18)} ${P(12, 20.5)}Z`;
  };
  // A candle-flame shape standing at (x, y), h tall, w wide.
  const flame = (x, y, h, w) => `M${r2(x - w)} ${r2(y)}C${r2(x - w)} ${r2(y - h * 0.5)} ${r2(x - w * 0.2)} ${r2(y - h * 0.7)} ${r2(x)} ${r2(y - h)}C${r2(x + w * 0.2)} ${r2(y - h * 0.7)} ${r2(x + w)} ${r2(y - h * 0.5)} ${r2(x + w)} ${r2(y)}Z`;
  // The theme's sky, top to bottom, as a gradient (theme colours by CSS variable).
  const sky = (id, y1, y2) => Art.sky(id, y1, y2);
  // An svg of the paint kit: its viewBox, its defs (orbs always), its markup; ids made unique.
  const svg = (vb, defs, inner, cls = '') => uniq(`<svg class="m-art ${cls}" viewBox="${vb}" aria-hidden="true"><defs>${orbDefs}${defs}</defs>${inner}</svg>`);

  // ---------- 1. The Star Map: the gilded glass map ----------
  // In a box: the chapter's constellation faint behind (Art.levelStars), and a
  // dotted path climbing through three levels: won (a gold orb), the one to
  // play (a seal lacquer orb in a turning dashed foil ring, as on the map),
  // and the next (smoked glass, warming).
  const mapScene = (x, y, w, h, { r = Math.min(w, h) * 0.12, cons = true } = {}) => {
    const L = Art.levelStars(S.sign);
    const P = s => [r2(x + w * (0.12 + s.x * 0.76)), r2(y + h * (0.06 + s.y * 0.6))];
    const lines = L.lines.map(([a, b]) => `M${P(L.stars[a]).join(' ')}L${P(L.stars[b]).join(' ')}`).join('');
    const nx = L.levels[2]; // the chapter's next star (level 72 is its second)
    const stars = L.stars.map((s, i) => (i === nx ? '' : `<path class="cs${i === L.levels[0] ? ' won' : ''}" d="${s4(...P(s), s.minor ? 0.9 : 1.5)}"/>`)).join('');
    const at = [[0.26, 0.86, 1], [0.52, 0.64, 1.15], [0.8, 0.42, 0.9]].map(([a, b, k]) => [r2(x + w * a), r2(y + h * b), r2(r * k)]);
    const seg = (p, q, bend) => { const mx = (p[0] + q[0]) / 2 + bend, my = (p[1] + q[1]) / 2 + bend; return `M${p[0]} ${p[1]}Q${r2(mx)} ${r2(my)} ${q[0]} ${q[1]}`; };
    const [g, c, n] = at, rr = c[2] * 1.62;
    return (cons ? `<g class="cons"><path class="cl" d="${lines}"/>${stars}<path class="cs nx tw" d="${s4(...P(L.stars[nx]), 2.6)}"/></g>` : '')
      + `<path class="path" d="${seg([r2(x + w * 0.04), r2(y + h * 1.04)], g, -3)}${seg(g, c, 3)}${seg(c, n, -3)}"/>`
      + orb(g[0], g[1], g[2], 'var(--foil)', 'won')
      + `<g class="nxo"><circle class="smoke" cx="${n[0]}" cy="${n[1]}" r="${n[2]}"/><circle class="warm" cx="${n[0]}" cy="${n[1]}" r="${r2(n[2] * 0.62)}"/><path class="hl" d="M${r2(n[0] - n[2] * 0.6)} ${r2(n[1] - n[2] * 0.2)}A${r2(n[2] * 0.66)} ${r2(n[2] * 0.66)} 0 0 1 ${r2(n[0] - n[2] * 0.1)} ${r2(n[1] - n[2] * 0.66)}"/></g>`
      + `<g class="cur">${orb(c[0], c[1], c[2], 'var(--seal)')}<g class="ring" style="transform-origin:${c[0]}px ${c[1]}px"><circle class="rd" cx="${c[0]}" cy="${c[1]}" r="${r2(rr)}"/>`
      + `<path class="rs" d="${[0, 90, 180, 270].map(a => s4(...pol(c[0], c[1], rr, a + 45), 1.6)).join('')}"/></g></g>`;
  };
  // A celestial globe on a brass stand: the map's glass in the round.
  const globe = () => svg('0 0 64 76', `${sky('gSky', 6, 54)}<clipPath id="gClip@"><circle cx="32" cy="30" r="22.5"/></clipPath>`
    + '<radialGradient id="gShade@" cx=".42" cy=".38" r=".64"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></radialGradient>',
  '<ellipse class="sh" cx="32" cy="72.5" rx="17" ry="3"/>'
    + '<path class="md" d="M20 71.5Q20 66 32 66T44 71.5Z"/><path class="m" d="M29.4 55h5.2v11.4h-5.2Z"/><path class="ln" d="M18 71.2h28"/>'
    + '<path class="mring" d="M10.6 41.5A24 24 0 0 0 53.4 41.5"/>'
    + '<circle cx="32" cy="30" r="22.5" fill="url(#gSky@)"/>'
    + `<g clip-path="url(#gClip@)">${mapScene(11, 9, 42, 42, { r: 4.8 })}<circle cx="32" cy="30" r="22.5" fill="url(#gShade@)"/></g>`
    + '<circle class="mer" cx="32" cy="30" r="24.6"/><path class="hl" d="M16.4 22.6A17 17 0 0 1 26 12.6"/>'
    + '<circle class="m" cx="32" cy="4.6" r="1.7"/><circle class="m" cx="32" cy="55.4" r="1.7"/>');

  // ---------- 2. The Star Forge: the Alchemist's Bench ----------
  // A round flask with the sky brewing in it (orbs in the theme's colours), its
  // cork, over a burner. Tap: the flame flares, it boils, the cork flies.
  const flaskInner = (cx = 30, cy = 42, R = 17, { burner = true } = {}) => {
    const fills = S.T.orbs, k = R / 17;
    const nx = R * 4.5 / 17, ny = Math.sqrt(R * R - nx * nx); // where the neck meets the bulb
    const neckTop = cy - R - 14 * k;
    const orbs = [[-6.4, -3], [0, -3], [6.4, -3], [-3.2, 2.6], [3.2, 2.6], [0, 8]].map(([dx, dy], i) => orb(cx + dx * k, cy + dy * k, 3.3 * k, fills[i % fills.length])).join('');
    const bubbles = [[-7, 0.2], [2, 1.1], [8, 0.6]].map(([dx, d]) => `<circle class="bb" cx="${r2(cx + dx * k)}" cy="${r2(cy + 13 * k)}" r="${r2(1.3 * k)}" style="animation-delay:-${d}s"/>`).join('');
    return `<g class="flask">`
      + (burner ? `<ellipse class="glow" cx="${cx}" cy="${r2(cy + R + 10 * k)}" rx="${r2(16 * k)}" ry="${r2(7 * k)}" fill="url(#fGlow@)"/>`
        + `<path class="m" d="M${r2(cx - 9 * k)} ${r2(cy + R + 21 * k)}h${r2(18 * k)}l${r2(-3 * k)} ${r2(-4 * k)}h${r2(-12 * k)}Z"/><path class="md" d="M${r2(cx - 3 * k)} ${r2(cy + R + 17 * k)}v${r2(-5 * k)}h${r2(6 * k)}v${r2(5 * k)}Z"/>`
        + `<path class="f1 fl" d="${flame(cx, cy + R + 12 * k, 10 * k, 4 * k)}"/><path class="f2 fl b" d="${flame(cx, cy + R + 12 * k, 6.5 * k, 2.4 * k)}"/>` : '')
      + `<circle cx="${cx}" cy="${cy}" r="${r2(R - 0.8)}" fill="url(#fSky@)"/>`
      + `<g clip-path="url(#fClip@)">${orbs}${bubbles}<circle class="boil" cx="${cx}" cy="${cy}" r="${R}" fill="url(#fBoil@)"/></g>`
      + `<path class="gl" d="M${r2(cx - nx)} ${r2(neckTop)}V${r2(cy - ny)}A${R} ${R} 0 1 0 ${r2(cx + nx)} ${r2(cy - ny)}V${r2(neckTop)}Z"/>`
      + `<path class="m" d="M${r2(cx - nx - 1.6 * k)} ${r2(neckTop - 0.6 * k)}h${r2(2 * nx + 3.2 * k)}v${r2(3 * k)}h${r2(-2 * nx - 3.2 * k)}Z"/>`
      + `<path class="cork" d="M${r2(cx - nx + 0.4)} ${r2(neckTop - 0.6 * k)}l${r2(-0.6 * k)} ${r2(-6 * k)}h${r2(2 * nx + 0.4 * k)}l${r2(-0.6 * k)} ${r2(6 * k)}Z"/>`
      + `<path class="hl" d="M${r2(cx - R * 0.66)} ${r2(cy - R * 0.2)}A${r2(R * 0.7)} ${r2(R * 0.7)} 0 0 1 ${r2(cx - R * 0.18)} ${r2(cy - R * 0.68)}M${r2(cx - nx + 1.4 * k)} ${r2(neckTop + 3.5 * k)}v${r2(8 * k)}"/>`
      + '</g>';
  };
  const flaskDefs = (cx = 30, cy = 42, R = 17) => `${sky('fSky', cy - R, cy + R)}<clipPath id="fClip@"><circle cx="${cx}" cy="${cy}" r="${r2(R - 0.8)}"/></clipPath>`
    + Art.rg('fGlow', cx, cy + R + 10 * R / 17, 16 * R / 17, 'var(--aF1)', 0.7, [0.45, 0.3]) + Art.rg('fBoil', cx, cy, R, 'var(--aLight)', 0.1, [0.6, 0.35]);
  const flask = () => svg('0 0 60 80', flaskDefs(), flaskInner());

  // ---------- 3. The Daily Fortune: the Eye of Fate ----------
  // The card back as the game draws it (TarotArt.back). Its eye is open and
  // glowing while a card waits (.waiting), shut once today's is drawn.
  const eyeCard = (cls = '') => uniq(TarotArt.back()).replace('<svg class="fo-art"', `<svg class="fo-art m-eye ${cls}"`);
  // Today's card face up (the Trump Cards' drawn state): TarotArt.face.
  const faceCard = (name, cls = '') => uniq(TarotArt.face(name)).replace('<svg class="fo-art"', `<svg class="fo-art m-face ${cls}"`);

  // ---------- 4. The Apothecary: the Cauldron ----------
  // An iron cauldron on a fire, its brew the Life Elixir, heart bubbles rising.
  const cauldronInner = (cx = 36, top = 40, { hearts = true, fire = true } = {}) => {
    const bub = [[-12, 0.2], [-3, 1.1], [7, 0.6], [14, 1.6]].map(([dx, d]) => `<circle class="bp" cx="${cx + dx}" cy="${top + 0.6}" r="${1.6 + Math.abs(dx) % 2}" style="animation-delay:-${d}s"/>`).join('');
    const hb = (x, y, r, d) => `<g class="hb" style="animation-delay:-${d}s"><circle class="hbg" cx="${x}" cy="${y}" r="${r}"/><path class="g" d="${heart(x, y + 0.4, r * 1.25)}"/><path class="hl" d="M${r2(x - r * 0.62)} ${r2(y - r * 0.2)}A${r2(r * 0.66)} ${r2(r * 0.66)} 0 0 1 ${r2(x - r * 0.1)} ${r2(y - r * 0.66)}"/></g>`;
    return '<g class="cauldron">'
      + (fire ? `<ellipse class="glow" cx="${cx}" cy="${top + 32}" rx="26" ry="9" fill="url(#cGlow@)"/>`
        + `<path class="wood" d="M${cx - 17} ${top + 36}l30 -6 2 3.4 -30 6Z"/><path class="wood" d="M${cx + 17} ${top + 36}l-30 -6 -2 3.4 30 6Z"/>`
        + [[-8, 11, 'f1'], [0, 15, 'f1'], [8, 10, 'f1'], [-3, 9, 'f2 b'], [4, 8, 'f2'], [0, 5, 'f3']].map(([dx, h, c]) => `<path class="${c} fl" d="${flame(cx + dx, top + 33, h, 3.6)}"/>`).join('') : '')
      + `<path class="ir" d="M${cx - 16} ${top + 20}l-4 9h3.4l4.6-7ZM${cx + 16} ${top + 20}l4 9h-3.4l-4.6-7Z"/>`
      + `<path class="ir" d="M${cx - 21} ${top}C${cx - 27} ${top + 9} ${cx - 23} ${top + 25} ${cx} ${top + 25}C${cx + 23} ${top + 25} ${cx + 27} ${top + 9} ${cx + 21} ${top}Z"/>`
      + `<path class="irl" d="M${cx - 21} ${top + 7}C${cx - 21} ${top + 13} ${cx - 17} ${top + 18} ${cx - 11} ${top + 20.5}"/>`
      + `<ellipse class="rim" cx="${cx}" cy="${top}" rx="23" ry="5.4"/><ellipse class="brew" cx="${cx}" cy="${top}" rx="19.6" ry="3.6"/>`
      + `<g clip-path="url(#cBrew@)"><ellipse class="brewl" cx="${cx - 6}" cy="${top - 1}" rx="9" ry="1.4"/>${bub}</g>`
      + `<path class="riml" d="M${cx - 20} ${top - 2}C${cx - 12} ${top - 5.6} ${cx + 12} ${top - 5.6} ${cx + 20} ${top - 2}"/>`
      + (hearts ? hb(cx - 11, top - 12, 4.6, 0) + hb(cx + 2, top - 21, 5.4, 1.4) + hb(cx + 13, top - 11, 4.2, 2.6) : '')
      + '</g>';
  };
  const cauldronDefs = (cx = 36, top = 40) => `<clipPath id="cBrew@"><ellipse cx="${cx}" cy="${top}" rx="19.6" ry="3.6"/></clipPath>` + Art.rg('cGlow', cx, top + 32, 26, 'var(--aF1)', 0.75, [0.45, 0.3]);
  const cauldron = () => svg('0 0 72 80', cauldronDefs(), cauldronInner());

  // ---------- 5. Themes: the Arcana Spread and the Wheel of the Year ----------
  // Three little tarot cards, each printed in a deck of its own (its card
  // stock, foil, sky and orbs): the one in use in front, two everyday decks
  // fanned behind; the Wheel of the Year turning behind them.
  const BASE = ['zodiac', 'haunted', 'tarot', 'bloodmoon'];
  const miniCard = (t, i) => {
    const [s0, s1, s2] = t.sky;
    return `<linearGradient id="mk${i}@" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s0}"/><stop offset=".55" stop-color="${s1}"/><stop offset="1" stop-color="${s2}"/></linearGradient>`;
  };
  const miniFace = (t, i) => {
    const u = t.ui;
    return `<rect width="24" height="38" rx="2.6" style="fill:${u.card};stroke:${u.foil};stroke-width:1"/>`
      + `<rect x="2.8" y="2.8" width="18.4" height="24.4" rx="1.4" fill="url(#mk${i}@)" style="stroke:color-mix(in srgb, ${u.foil} 60%, ${u.card});stroke-width:.5"/>`
      + orb(9.4, 10.6, 2.9, t.orbs[0]) + orb(14.6, 10.6, 2.9, t.orbs[1]) + orb(12, 15.2, 2.9, t.orbs[3])
      + `<path d="${s4(12, 22.6, 1.8)}" style="fill:${u.foil}"/>`
      + `<rect x="4.4" y="29.6" width="15.2" height="5" rx="1" style="fill:color-mix(in srgb, ${u.card} 35%, #000);stroke:${u.foil};stroke-width:.5"/>`
      + `<path d="M7 32.1h10" style="stroke:${u.foil};stroke-width:.7;stroke-dasharray:1.4 1"/>`;
  };
  const spreadThemes = () => {
    const cur = S.T, others = BASE.filter(id => id !== cur.id).slice(0, 2).map(id => S.THEMES.find(t => t.id === id));
    return [others[0], cur, others[1]];
  };
  const spreadInner = (cx = 38, by = 66, { wheel = true } = {}) => {
    const ts = spreadThemes();
    const wh = wheel ? `<g class="wheel" style="transform-origin:${cx}px ${by - 40}px"><circle class="wr" cx="${cx}" cy="${by - 40}" r="23"/><circle class="wr2" cx="${cx}" cy="${by - 40}" r="19.5"/>`
      + `<path class="ws" d="${Art.spokes(cx, by - 40, 8, 4, 19.5)}"/><path class="wd" d="${Array.from({ length: 8 }, (_, i) => circ(...pol(cx, by - 40, 23, i * 45 + 22.5), 1.5)).join('')}"/>`
      + `<circle class="m" cx="${cx}" cy="${by - 40}" r="3.2"/></g>` : '';
    const card = (t, i, rot) => `<g class="mc mc${i}" style="transform-origin:${cx}px ${by}px;--r:${rot}deg"><g transform="translate(${cx - 12} ${by - 40})">${miniFace(t, i)}</g></g>`;
    return wh + '<g class="spread">' + card(ts[0], 0, -24) + card(ts[2], 2, 24) + card(ts[1], 1, 0) + '</g>';
  };
  const spreadDefs = () => spreadThemes().map(miniCard).join('');
  const spread = () => svg('0 0 76 72', spreadDefs(), spreadInner());

  // ---------- 6. Settings: a brass cog, quieter ----------
  const cogPath = (cx, cy, ro, ri, n = 8) => Array.from({ length: n }, (_, i) => {
    const a = (i * 360) / n, w = 180 / n;
    return [pol(cx, cy, ri, a - w * 0.62), pol(cx, cy, ro, a - w * 0.36), pol(cx, cy, ro, a + w * 0.36), pol(cx, cy, ri, a + w * 0.62)].map(p => p.join(' ')).join('L');
  }).map((s, i) => `${i ? 'L' : 'M'}${s}`).join('') + 'Z';
  const cogInner = (cx = 24, cy = 24, ro = 17, ri = 13.2) => `<g class="cog" style="transform-origin:${cx}px ${cy}px"><path class="cg" d="${cogPath(cx, cy, ro, ri)}"/>`
    + `<circle class="cgr" cx="${cx}" cy="${cy}" r="${r2(ri * 0.68)}"/><circle class="cgh" cx="${cx}" cy="${cy}" r="${r2(ri * 0.32)}"/>`
    + `<path class="cgl" d="M${r2(cx - ri * 0.86)} ${r2(cy - ri * 0.2)}A${r2(ri * 0.88)} ${r2(ri * 0.88)} 0 0 1 ${r2(cx - ri * 0.2)} ${r2(cy - ri * 0.86)}"/></g>`;
  const cog = () => svg('0 0 48 48', '', cogInner());

  // A drawing set inside another at (x, y), w by h (its own viewBox kept).
  const nest = (svgStr, x, y, w, h) => svgStr.replace('<svg ', `<svg x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" `);

  // The Curio Shelf (js/ui.js renderHome): the Eye of Fate propped on a brass
  // stand, and the cog on a little foot; the rest stand as they are.
  const eyeOnStand = () => svg('0 0 60 80', '', '<path class="md" d="M14 79L28 12h4l14 67h-4.4L30 22 18.4 79Z"/>'
    + nest(eyeCard(), 11.5, 6, 37, 59.2)
    + '<path class="m" d="M8.5 64.6h43v3.6h-43Z"/><path class="ln" d="M10 66.4h40"/>');
  const cogOnFoot = () => svg('0 0 48 52', '', '<path class="md" d="M15 51.5l3-7h12l3 7Z"/>' + cogInner(24, 24, 18, 14));
  const SHELF = { map: globe, forge: flask, fortune: eyeOnStand, shop: cauldron, themes: spread, settings: cogOnFoot };

  return { S, setTheme, SHELF, orb, heart, flame, mapScene, globe, flask, eyeCard, faceCard, cauldron, spread, cog, nest };
})();

if (typeof module !== 'undefined') module.exports = { MenuArt };
