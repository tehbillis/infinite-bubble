'use strict';
// The Daily Fortune's cards, drawn: the Eye of Fate back (an eye in the seal
// colour at the heart of a gold sunburst, as the Astral Chest's lock), the
// reading cloth they lie on, and a painted face for each card in TAROT
// (js/content.js). A card is 100 x 160: its number above, the painting in a
// window (9..91 x 17..118), and its name plate below (HTML, over the svg, in
// js/ui.js). Colours are the theme's, by class (.F foil, .F2 dim foil, .S
// seal, .C card2, .K card, .J jet, .T text, .N none; strokes .sf .sf2 .sj
// .ss .st), plus the game's orb colours where an orb is drawn. '@' stands
// for an id unique on the page (Art.uniq).

const TarotArt = (() => {
  const r2 = n => Math.round(n * 100) / 100;
  const rad = d => (d * Math.PI) / 180;
  // A point at radius r, deg clockwise from straight up.
  const pol = (cx, cy, r, deg) => [r2(cx + r * Math.sin(rad(deg))), r2(cy - r * Math.cos(rad(deg)))];
  // Four-pointed star.
  const s4 = (x, y, r, w = r * 0.24) =>
    `M${r2(x)} ${r2(y - r)}L${r2(x + w)} ${r2(y - w)}L${r2(x + r)} ${r2(y)}L${r2(x + w)} ${r2(y + w)}L${r2(x)} ${r2(y + r)}L${r2(x - w)} ${r2(y + w)}L${r2(x - r)} ${r2(y)}L${r2(x - w)} ${r2(y - w)}Z`;
  // n-pointed star, points r, waist ri.
  const sN = (x, y, n, r, ri, rot = 0) =>
    Array.from({ length: n * 2 }, (_, i) => `${i ? 'L' : 'M'}${pol(x, y, i % 2 ? ri : r, rot + (i * 180) / n).join(' ')}`).join('') + 'Z';
  const s5 = (x, y, r, ri = r * 0.45, rot = 0) => sN(x, y, 5, r, ri, rot);
  // Spokes from r0 to r1.
  const spokes = (cx, cy, n, r0, r1, from = 0) => Array.from({ length: n }, (_, i) => {
    const a = from + (i * 360) / n;
    return `M${pol(cx, cy, r0, a).join(' ')}L${pol(cx, cy, r1, a).join(' ')}`;
  }).join('');
  // A pointed ray (triangle) from r0 to r1.
  const ray = (cx, cy, r0, r1, deg, h) =>
    `M${pol(cx, cy, r0, deg - h).join(' ')}L${pol(cx, cy, r1, deg).join(' ')}L${pol(cx, cy, r0, deg + h).join(' ')}Z`;
  // A wavy ray, as a stroked line.
  const wavy = (cx, cy, r0, r1, deg, amp = 1.4, waves = 3) => {
    const pts = [];
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, r = r0 + (r1 - r0) * t, off = Math.sin(t * waves * Math.PI * 2) * amp * (1 - t * 0.4);
      const [x, y] = pol(cx, cy, r, deg);
      pts.push(`${r2(x + Math.cos(rad(deg)) * off)} ${r2(y + Math.sin(rad(deg)) * off)}`);
    }
    return `M${pts.join('L')}`;
  };
  // Dots round a circle.
  const dots = (cx, cy, n, r, size, cls = '', from = 0) => Array.from({ length: n }, (_, i) => {
    const [x, y] = pol(cx, cy, r, from + (i * 360) / n);
    return `<circle${cls ? ` class="${cls}"` : ''} cx="${x}" cy="${y}" r="${size}"/>`;
  }).join('');
  // A crescent: the disc at (cx, cy) r, bitten by a disc offset (dx, dy) of radius rb.
  const crescent = (cx, cy, r, dx, dy, rb = r) => {
    // Points where the two circles cross.
    const d = Math.hypot(dx, dy), a = (r * r - rb * rb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r * r - a * a));
    const ux = dx / d, uy = dy / d;
    const px = cx + a * ux, py = cy + a * uy;
    const p1 = [r2(px + h * -uy), r2(py + h * ux)], p2 = [r2(px - h * -uy), r2(py - h * ux)];
    return `M${p1.join(' ')}A${r} ${r} 0 1 1 ${p2.join(' ')}A${rb} ${rb} 0 0 0 ${p1.join(' ')}Z`;
  };
  // An almond (eye) shape, w each side, h tall.
  const almond = (cx, cy, w, h) => `M${r2(cx - w)} ${cy}Q${cx} ${r2(cy - h)} ${r2(cx + w)} ${cy}Q${cx} ${r2(cy + h)} ${r2(cx - w)} ${cy}Z`;
  // A leaf (pointed ellipse) from (x, y), length l, at deg, width w.
  const leaf = (x, y, l, deg, w = l * 0.32) => {
    const tip = pol(x, y, l, deg), m1 = pol(...pol(x, y, l / 2, deg), w, deg - 90), m2 = pol(...pol(x, y, l / 2, deg), w, deg + 90);
    return `M${r2(x)} ${r2(y)}Q${m1.join(' ')} ${tip.join(' ')}Q${m2.join(' ')} ${r2(x)} ${r2(y)}Z`;
  };
  // A heart, centred at (x, y), s wide.
  const heart = (x, y, s) => {
    const k = s / 17;
    const P = (px, py) => `${r2(x + (px - 12) * k)} ${r2(y + (py - 13) * k)}`;
    return `M${P(12, 20.5)}C${P(8, 18)} ${P(3.5, 14.2)} ${P(3.5, 9.2)}A${r2(4.6 * k)} ${r2(4.6 * k)} 0 0 1 ${P(12, 6.6)}A${r2(4.6 * k)} ${r2(4.6 * k)} 0 0 1 ${P(20.5, 9.2)}C${P(20.5, 14.2)} ${P(16, 18)} ${P(12, 20.5)}Z`;
  };
  // A glossy orb, lit from the upper left as the game's orbs are ('@' becomes a unique suffix).
  const orb = (id, cx, cy, r, fill) =>
    `<radialGradient id="${id}@" cx="0.36" cy="0.34" r="0.75"><stop offset="0" style="stop-color:#fff;stop-opacity:.55"/><stop offset=".35" style="stop-color:${fill}"/><stop offset="1" style="stop-color:${fill}"/></radialGradient>`
    + `<radialGradient id="${id}s@" cx="0.36" cy="0.34" r="0.8"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>`
    + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id}@)"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${id}s@)"/>`
    + `<ellipse cx="${r2(cx - r * 0.36)}" cy="${r2(cy - r * 0.48)}" rx="${r2(r * 0.34)}" ry="${r2(r * 0.2)}" fill="#fff" opacity=".85" transform="rotate(-28 ${r2(cx - r * 0.36)} ${r2(cy - r * 0.48)})"/>`;
  // A radial gradient of one colour, fading out.
  const rg = (id, cx, cy, r, color, o0 = 1, mid = null) =>
    `<radialGradient id="${id}@" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}">`
    + `<stop offset="0" style="stop-color:${color};stop-opacity:${o0}"/>`
    + (mid ? `<stop offset="${mid[0]}" style="stop-color:${color};stop-opacity:${mid[1]}"/>` : '')
    + `<stop offset="1" style="stop-color:${color};stop-opacity:0"/></radialGradient>`;
  // A linear gradient between two colours (CSS colours, so theme variables work).
  const lg = (id, x1, y1, x2, y2, c0, c1) =>
    `<linearGradient id="${id}@" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">`
    + `<stop offset="0" style="stop-color:${c0}"/><stop offset="1" style="stop-color:${c1}"/></linearGradient>`;

  const W = { x: 9, y: 17, w: 82, h: 101 };
  const sky = (top, bottom) => lg('sky', 0, W.y, 0, W.y + W.h, top, bottom);
  const DEEP = ['color-mix(in srgb, var(--seal) 22%, var(--card2))', 'var(--jet)'];

  // Small twinkling stars: [x, y, r].
  const twinkles = list => list.map(([x, y, r]) => `<path class="F tw" d="${s4(x, y, r)}"/>`).join('');
  // Wave lines across the window.
  const waves = (y0, n, gap, amp = 1.2, cls = 'sf2') => Array.from({ length: n }, (_, i) => {
    const y = y0 + i * gap;
    let d = `M${W.x} ${y}`;
    for (let x = W.x; x < W.x + W.w; x += 8) d += `q2 ${-amp} 4 0t4 0`;
    return `<path class="N ${cls}" stroke-width=".8" d="${d}"/>`;
  }).join('');

  const ARCANA = {
    'The Star': {
      num: 'XVII',
      sky: DEEP,
      art: () => rg('glow', 50, 50, 42, 'var(--foil)', 0.38, [0.45, 0.12])
        + '<rect x="9" y="17" width="82" height="101" fill="url(#glow@)"/>'
        // distant hills and the pool the starlight falls into
        + '<path class="C sf2" stroke-width=".8" d="M9 99Q24 88 38 96T66 94T91 97V118H9Z"/>'
        + '<path class="J" d="M9 104Q50 99 91 104V118H9Z"/>'
        + `<path class="N sf" stroke-width=".9" d="M9 104Q50 99 91 104"/>`
        + '<ellipse class="N sf" stroke-width=".8" cx="50" cy="109" rx="9" ry="2"/><ellipse class="N sf2" stroke-width=".7" cx="50" cy="109.5" rx="17" ry="3.6"/>'
        + '<path class="N sf" stroke-width="1.1" stroke-dasharray="1 3.2" d="M50 72V104"/>'
        + `<path class="F" d="${s4(43, 88, 1.6)}"/><path class="F" d="${s4(58, 95, 1.3)}"/>`
        // the great star: eight points, a lighter star on it, the stardust's seal at its heart
        + `<path class="F sj" stroke-width=".6" d="${sN(50, 50, 8, 21, 7.2)}"/>`
        + `<path class="T" opacity=".75" d="${sN(50, 50, 8, 11, 3.6, 22.5)}"/>`
        + '<circle class="S sj" stroke-width=".7" cx="50" cy="50" r="3.2"/>'
        // the seven small stars
        + [[21, 29, 4.4], [79, 29, 4.4], [16, 55, 3.6], [84, 55, 3.6], [27, 76, 3.2], [73, 76, 3.2], [50, 22.5, 0]]
          .filter(s => s[2]).map(([x, y, r]) => `<path class="F tw" d="${sN(x, y, 8, r, r * 0.38)}"/>`).join('')
        + twinkles([[36, 33, 1.4], [64, 34, 1.3], [33, 64, 1.2], [67, 63, 1.2]]),
    },

    'The Moon': {
      num: 'XVIII',
      sky: DEEP,
      art: () => rg('glow', 50, 44, 34, 'var(--text)', 0.22, [0.5, 0.06])
        + '<rect x="9" y="17" width="82" height="101" fill="url(#glow@)"/>'
        + '<circle class="C sf2" stroke-width=".8" cx="50" cy="44" r="19"/>'
        + `<path class="F sj" stroke-width=".6" d="${crescent(50, 44, 19, 10, -4, 16.5)}"/>`
        + '<circle class="N sj" stroke-width=".7" cx="38" cy="40" r="2"/><circle class="N sj" stroke-width=".6" cx="40.5" cy="52" r="1.4"/>'
        // dew falling from the moon
        + [[36, 70], [50, 73], [64, 70], [43, 81], [57, 81]].map(([x, y]) => `<path class="F" d="M${x} ${y - 3.4}Q${x + 2.2} ${y} ${x} ${y + 1.2}Q${x - 2.2} ${y} ${x} ${y - 3.4}Z"/>`).join('')
        // two towers on the horizon, a path between them, the pool below
        + '<path class="J" d="M9 98Q50 92 91 98V118H9Z"/>'
        + '<path class="C sf" stroke-width=".9" d="M13 99V69H15.5V66H18V69H20.5V66H23V69H25.5V99Z"/><rect class="S" x="17.6" y="75" width="3.2" height="5" rx="1.6"/>'
        + '<path class="C sf" stroke-width=".9" d="M74.5 99V69H77V66H79.5V69H82V66H84.5V69H87V99Z"/><rect class="S" x="79.2" y="75" width="3.2" height="5" rx="1.6"/>'
        + '<path class="N sf2" stroke-width="2.2" stroke-dasharray="2.4 2" d="M50 118C44 112 58 106 50 101S47 96 50 93"/>'
        + waves(108, 2, 5),
    },

    'The Sun': {
      num: 'XIX',
      sky: ['color-mix(in srgb, var(--foil) 34%, var(--card2))', 'var(--jet)'],
      art: () => rg('glow', 50, 52, 46, 'var(--foil)', 0.45, [0.4, 0.18])
        + '<rect x="9" y="17" width="82" height="101" fill="url(#glow@)"/>'
        + `<g class="spin slow">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<path class="F" d="${ray(50, 52, 15, 37, a, 7)}"/>`).join('')}`
        + `${[22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5].map(a => `<path class="N sf" stroke-width="1.3" d="${wavy(50, 52, 17, 33, a, 1.3, 2.5)}"/>`).join('')}</g>`
        + '<circle class="F sj" stroke-width=".7" cx="50" cy="52" r="15"/>'
        + '<circle class="N sj" stroke-width=".5" opacity=".5" cx="50" cy="52" r="12.4"/>'
        // a sleepy, happy face
        + '<path class="N sj" stroke-width="1.1" d="M43 49.5q2.2 2 4.4 0M52.6 49.5q2.2 2 4.4 0M45.6 56.5q4.4 3.6 8.8 0"/>'
        + '<circle class="S" opacity=".7" cx="42.6" cy="54.6" r="1.6"/><circle class="S" opacity=".7" cx="57.4" cy="54.6" r="1.6"/>'
        // sunflowers over a garden wall
        + [[25, 92, 6.4], [50, 89, 7], [75, 92, 6.4]].map(([x, y, r]) => `<path class="N sf2" stroke-width="1.2" d="M${x} ${y}V104"/>`
          + `<path class="F sj" stroke-width=".5" d="${sN(x, y, 12, r, r * 0.6)}"/><circle class="S sj" stroke-width=".5" cx="${x}" cy="${y}" r="${r2(r * 0.42)}"/>`).join('')
        + '<path class="C sf" stroke-width=".9" d="M9 100H91V118H9Z"/>'
        + '<path class="N sf2" stroke-width=".7" d="M9 106H91M9 112H91M20 100V106M40 100V106M60 100V106M80 100V106M30 106V112M50 106V112M70 106V112M20 112V118M40 112V118M60 112V118M80 112V118"/>',
    },

    'The Magician': {
      num: 'I',
      sky: DEEP,
      art: () => rg('glow', 58, 40, 30, 'var(--foil)', 0.4, [0.35, 0.1])
        + '<rect x="9" y="17" width="82" height="101" fill="url(#glow@)"/>'
        + '<path class="N sf" stroke-width="1.8" d="M50 29C44 21 35 23 35 29S44 37 50 29S65 21 65 29S56 37 50 29Z"/>'
        // the wand, its tip a star
        + '<path class="N sj" stroke-width="4" d="M37 78L58 44"/><path class="N sf" stroke-width="2.4" d="M37 78L58 44"/>'
        + `<path class="T" d="${s4(59.5, 41.5, 7, 1.6)}"/><path class="F" d="${s4(59.5, 41.5, 3.6, 1)}"/>`
        + twinkles([[70, 36, 1.8], [66, 52, 1.4], [48, 38, 1.3], [74, 46, 1.1]])
        // the table and what lies on it: a cup, a coin, a blade, an orb
        + '<path class="C sf" stroke-width=".9" d="M13 89L18 84H82L87 89Z"/><path class="K sf" stroke-width=".9" d="M15 89H85V118H15Z"/>'
        + '<path class="N sf2" stroke-width=".7" d="M19 93H81V114H19Z"/>'
        + `<path class="F2" d="${s4(50, 103.5, 5, 1.3)}"/>`
        + '<path class="F sj" stroke-width=".6" d="M20 72H32Q31 80 26 80Q21 80 20 72Z"/><path class="F sj" stroke-width=".6" d="M25 80H27V83.4H29.4V85H22.6V83.4H25Z"/>'
        + '<ellipse class="F sj" stroke-width=".6" cx="41" cy="80" rx="5.4" ry="4.4"/>' + `<path class="N sj" stroke-width=".6" d="${s5(41, 80.2, 3.3, 1.3)}"/>`
        + '<path class="T sj" stroke-width=".5" d="M64.5 65L66 63.2L67.5 65V79H64.5Z"/><path class="F sj" stroke-width=".5" d="M61 79H71V80.8H61ZM65 80.8H67V85H65Z"/>'
        + orb('o1', 78, 79, 5.4, '#ff4f6d'),
    },

    'Wheel of Fortune': {
      num: 'X',
      sky: DEEP,
      art: () => {
        const cloud = (x, y, s, flip) => `<path class="C sf2" stroke-width=".8" transform="translate(${x} ${y}) scale(${flip ? -s : s} ${s})" d="M-8 3Q-9 -2 -4 -2Q-3 -6 1 -5Q4 -8 7 -4Q11 -4 10 0Q12 3 8 4Z"/>`;
        return rg('glow', 50, 66, 40, 'var(--foil)', 0.3, [0.5, 0.1])
          + '<rect x="9" y="17" width="82" height="101" fill="url(#glow@)"/>'
          + cloud(20, 27, 1, false) + cloud(80, 27, 1, true) + cloud(20, 109, 0.9, false) + cloud(80, 109, 0.9, true)
          + '<g class="spin">'
          + '<circle class="C sf" stroke-width="1.6" cx="50" cy="66" r="29"/>'
          + '<circle class="N sf2" stroke-width=".9" cx="50" cy="66" r="23.5"/>'
          + `<path class="N sf" stroke-width="1" d="${spokes(50, 66, 8, 4.4, 23.5)}"/>`
          + '<circle class="K sf" stroke-width="1" cx="50" cy="66" r="11"/>'
          + `<path class="F" d="${sN(50, 66, 8, 9, 3.4, 22.5)}"/>`
          + [0, 90, 180, 270].map((a, i) => { const [x, y] = pol(50, 66, 26.2, a + 45); return orb(`w${i}`, x, y, 3.3, ['#ff4f6d', '#ffb627', '#3fe0a0', '#58b8ff'][i]); }).join('')
          + [0, 90, 180, 270].map(a => { const [x, y] = pol(50, 66, 26.2, a); return `<path class="F" d="${s4(x, y, 2.4)}"/>`; }).join('')
          + '</g><circle class="S sj" stroke-width=".7" cx="50" cy="66" r="3.4"/>'
          + '<path class="S sj" stroke-width=".6" d="M46 32H54L50 39.5Z"/>'
          + twinkles([[50, 23, 1.6], [16, 66, 1.4], [84, 66, 1.4]]);
      },
    },

    'The High Priestess': {
      num: 'II',
      sky: DEEP,
      art: () => {
        const ball = 'M50 59a12.5 12.5 0 1 0 0.01 0Z';
        return '<path style="fill:color-mix(in srgb, var(--seal) 62%, var(--card))" d="M22 38H78V112H22Z"/>'
          // pomegranates on the veil
          + Array.from({ length: 4 }, (_, r) => Array.from({ length: 3 }, (_, c) => {
            const x = 31 + c * 19 + (r % 2 ? 9.5 : 0), y = 46 + r * 17;
            return x < 78 ? `<circle class="F2" cx="${x}" cy="${y}" r="2"/><path class="F2" d="M${x - 1.2} ${y - 1.6}L${x} ${y - 3.6}L${x + 1.2} ${y - 1.6}Z"/>` : '';
          }).join('')).join('')
          // the two pillars, dark and light
          + '<path class="J sf" stroke-width=".9" d="M12 112V42H23V112ZM10.5 42H24.5V37H10.5ZM10.5 112H24.5V116H10.5Z"/>'
          + '<path class="F sj" stroke-width=".6" d="M77 112V42H88V112ZM75.5 42H89.5V37H75.5ZM75.5 112H89.5V116H75.5Z"/>'
          // the triple moon above, the crystal ball held before the veil, a crescent at her feet
          + `<circle class="F" cx="50" cy="27" r="4.6"/><path class="F" d="${crescent(40, 27, 4.4, 3.2, 0, 4)}"/><path class="F" d="${crescent(60, 27, 4.4, -3.2, 0, 4)}"/>`
          + '<path class="F2 sj" stroke-width=".6" d="M42 87H58L55 81H45Z"/>'
          + `<clipPath id="ball@"><path d="${ball}"/></clipPath>`
          + `<path class="C sf" stroke-width="1.3" d="${ball}"/>`
          + `<g clip-path="url(#ball@)">${rg('m1', 46, 68, 9, '#9a63ff', 0.85)}${rg('m2', 55, 69, 8, '#58b8ff', 0.75)}${rg('m3', 50, 76, 8, '#ff4f6d', 0.6)}`
          + '<circle cx="46" cy="68" r="9" fill="url(#m1@)"/><circle cx="55" cy="69" r="8" fill="url(#m2@)"/><circle cx="50" cy="76" r="8" fill="url(#m3@)"/></g>'
          + '<path class="N st" stroke-width="1" opacity=".7" d="M43.5 66a7.5 7.5 0 0 1 5-5"/>'
          + `<path class="T tw" d="${s4(54, 74, 3)}"/>`
          + `<path class="F sj" stroke-width=".5" d="${crescent(50, 104, 8, 0, -4.5, 7.4)}"/>`;
      },
    },

    'The Empress': {
      num: 'III',
      sky: ['color-mix(in srgb, var(--foil) 16%, var(--card2))', 'var(--jet)'],
      art: () => rg('glow', 50, 62, 34, 'var(--foil)', 0.3, [0.5, 0.1])
        + '<rect x="9" y="17" width="82" height="101" fill="url(#glow@)"/>'
        // a crown of twelve stars
        + Array.from({ length: 12 }, (_, i) => { const [x, y] = pol(50, 66, 38, -76 + (i * 152) / 11); return `<path class="F${i % 3 ? '' : ' tw'}" d="${s5(x, y, 2.6, 1.1)}"/>`; }).join('')
        // her heart-shield and its sign
        + `<path class="S sf" stroke-width="1.4" d="${heart(50, 64, 40)}"/>`
        + `<path class="N sj" stroke-width=".6" opacity=".6" d="${heart(50, 64.6, 33)}"/>`
        + '<circle class="N sf" stroke-width="1.8" cx="50" cy="58" r="6.2"/><path class="N sf" stroke-width="1.8" d="M50 64.2V76M44.8 70.4H55.2"/>'
        // ripe wheat
        + [[17, 1], [27, -1], [73, 1], [83, -1]].map(([x, s]) => `<path class="N sf" stroke-width="1" d="M${x} 118Q${x + s * 2} 104 ${x} 92"/>`
          + [0, 1, 2, 3].map(k => `<path class="F" d="${leaf(x + (k % 2 ? 0.6 : -0.6), 104 - k * 3.6, 5, k % 2 ? 35 : -35, 1.5)}"/>`).join('')
          + `<path class="F" d="${leaf(x, 92.5, 5, 0, 1.5)}"/>`).join('')
        + '<path class="C sf2" stroke-width=".8" d="M9 112Q50 106 91 112V118H9Z"/>',
    },

    Death: {
      num: 'XIII',
      sky: ['var(--jet)', 'color-mix(in srgb, var(--seal) 45%, var(--card2))'],
      art: () => rg('glow', 50, 92, 38, 'var(--foil)', 0.7, [0.3, 0.25])
        + '<rect x="9" y="17" width="82" height="101" fill="url(#glow@)"/>'
        // the sun coming up between two towers: an ending, and a beginning
        + `<path class="F2" d="${[-60, -30, 0, 30, 60].map(a => ray(50, 92, 14, 30, a, 4)).join('')}"/>`
        + '<path class="F sj" stroke-width=".6" d="M37 92A13 13 0 0 1 63 92Z"/>'
        + '<path class="J sf2" stroke-width=".8" d="M15 93V66H18V63H21V66H24V63H27V93Z"/><path class="J sf2" stroke-width=".8" d="M73 93V66H76V63H79V66H82V63H85V93Z"/>'
        + '<path class="C" d="M9 92H91V118H9Z"/>' + waves(97, 2, 5, 1, 'sf2')
        // the black banner with its white rose
        + '<path class="N sf" stroke-width="1.6" d="M24 112V24"/>' + `<path class="F" d="${s4(24, 22, 3)}"/>`
        + '<path class="J sf" stroke-width="1" d="M24.8 27H70L66 39L70 51H24.8Z"/>'
        + Array.from({ length: 5 }, (_, i) => { const [x, y] = pol(45, 39, 4.6, i * 72); return `<circle class="T sj" stroke-width=".5" cx="${x}" cy="${y}" r="4"/>`; }).join('')
        + '<circle class="T sj" stroke-width=".5" cx="45" cy="39" r="3.4"/><circle class="S" cx="45" cy="39" r="1.8"/>'
        // a little skull at rest, a moth flying up
        + '<path class="T sj" stroke-width=".7" d="M60 99c-4.6 0-8 3.2-8 7.4c0 2.6 1.3 4.6 3.2 5.7V115h9.6v-2.9c1.9-1.1 3.2-3.1 3.2-5.7C68 102.2 64.6 99 60 99Z"/>'
        + '<circle class="S" cx="56.9" cy="106.6" r="2"/><circle class="S" cx="63.1" cy="106.6" r="2"/><path class="J" d="M60 109l-1 1.8h2Z"/><path class="N sj" stroke-width=".6" d="M58.2 112.6v2.2M61.8 112.6v2.2"/>'
        + '<g class="tw"><path class="S sj" stroke-width=".5" d="M76 46q-6-5-7 1q2 3 7-1q6-5 7 1q-2 3-7-1Z"/><path class="N sf" stroke-width=".6" d="M76 44v4"/></g>',
    },

    'The Lovers': {
      num: 'VI',
      sky: DEEP,
      art: () => rg('glow', 50, 32, 40, 'var(--foil)', 0.45, [0.35, 0.12])
        + '<rect x="9" y="17" width="82" height="101" fill="url(#glow@)"/>'
        + `<path class="F" d="${Array.from({ length: 12 }, (_, i) => ray(50, 33, 9, i % 2 ? 15 : 19, i * 30, 5)).join('')}"/>`
        + '<circle class="F sj" stroke-width=".6" cx="50" cy="33" r="8"/>'
        // the mountain between them
        + '<path class="C sf2" stroke-width=".8" d="M14 118L50 56L86 118Z"/>'
        // a heart over two orbs that match
        + `<path class="S sf" stroke-width="1.3" d="${heart(50, 72, 22)}"/>`
        + '<path class="N sj" stroke-width=".7" d="M58.6 70.8c-.2 2.2-1.6 4.4-3.8 6.4M56.4 72.2c-.3 1.6-1.3 3.2-2.9 4.7"/>'
        + `<path class="F tw" d="${s4(50, 60.5, 2.6)}"/>`
        + orb('l1', 39, 102, 11, '#ff4f6d') + orb('l2', 61, 102, 11, '#ff4f6d')
        + twinkles([[22, 50, 1.6], [78, 50, 1.6], [28, 84, 1.2], [72, 84, 1.2]]),
    },

    'The World': {
      num: 'XXI',
      sky: DEEP,
      art: () => {
        const n = 36, out = [];
        for (let i = 0; i < n; i++) {
          const t = (i / n) * Math.PI * 2, x = 50 + 24 * Math.sin(t), y = 67 - 35 * Math.cos(t);
          const right = Math.sin(t) > 0, k = right ? -1 : 1;
          const deg = (Math.atan2(k * 24 * Math.cos(t), -k * 35 * Math.sin(t)) * 180) / Math.PI;
          if (Math.abs(Math.sin(t)) < 0.1) continue;
          out.push(`<path class="${i % 2 ? 'F' : 'F2'} sj" stroke-width=".4" d="${leaf(r2(x), r2(y), 8.5, deg + (right ? 30 : -30), 2.8)}"/>`);
        }
        return rg('glow', 50, 67, 36, 'var(--foil)', 0.28, [0.5, 0.1])
          + '<rect x="9" y="17" width="82" height="101" fill="url(#glow@)"/>'
          + '<ellipse class="N sf2" stroke-width="1" cx="50" cy="67" rx="24" ry="35"/>' + out.join('')
          + '<path class="S sj" stroke-width=".5" d="M50 32L44 28.4V35.6ZM50 32L56 28.4V35.6Z"/><circle class="S sj" stroke-width=".5" cx="50" cy="32" r="1.8"/>'
          + '<path class="S sj" stroke-width=".5" d="M50 102L44 98.4V105.6ZM50 102L56 98.4V105.6Z"/><circle class="S sj" stroke-width=".5" cx="50" cy="102" r="1.8"/>'
          + orb('g', 50, 67, 13, '#58b8ff')
          + '<ellipse class="N sf" stroke-width=".7" opacity=".7" cx="50" cy="67" rx="5.5" ry="13"/><path class="N sf" stroke-width=".7" opacity=".7" d="M37 67H63M38.5 60.5H61.5M38.5 73.5H61.5"/>'
          + [[18, 28], [82, 28], [18, 106], [82, 106]].map(([x, y]) => `<path class="F tw" d="${s4(x, y, 4.4)}"/>`).join('');
      },
    },
  };

  // A face's svg ('@' still to be made unique).
  const faceSvg = name => {
    const a = ARCANA[name];
    return `<svg class="fo-art" viewBox="0 0 100 160" aria-hidden="true"><defs>${sky(...a.sky)}<clipPath id="win@"><rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" rx="3"/></clipPath></defs>`
      + `<rect x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" rx="3" fill="url(#sky@)"/>`
      + `<g clip-path="url(#win@)">${a.art()}</g>`
      + `<rect class="N sf2" stroke-width=".9" x="${W.x}" y="${W.y}" width="${W.w}" height="${W.h}" rx="3"/>`
      + `<path class="F" d="${s4(9, 17, 2.6)}${s4(91, 17, 2.6)}"/>`
      + '</svg>';
  };

  // ---- The back: the Eye of Fate; and the reading cloth ----
  const C = [50, 80];
  const back = () => {
    const rays = Array.from({ length: 24 }, (_, i) => `<path class="${i % 2 ? 'F2' : 'F'}" d="${ray(...C, 18, i % 2 ? 36 : 48, i * 15, i % 2 ? 2.6 : 3.4)}"/>`).join('');
    const fan = (x, y, from) => `<g opacity=".8">${[0, 22.5, 45, 67.5, 90].map(a => `<path class="F2" d="${ray(x, y, 1, 9, from + a, 4)}"/>`).join('')}</g>`;
    return `<svg class="fo-art" viewBox="0 0 100 160" aria-hidden="true">
<defs>${rg('g', 50, 80, 50, 'var(--seal)', 0.7, [0.6, 0.2])}<clipPath id="eye@"><path d="${almond(50, 80, 14, 9.2)}"/></clipPath></defs>
<rect class="J" width="100" height="160" rx="7"/>
<rect width="100" height="160" rx="7" fill="url(#g@)"/>
<g class="sb">${rays}</g>
${fan(9, 9, 90)}${fan(91, 9, 180)}${fan(9, 151, 0)}${fan(91, 151, 270)}
<circle class="C sf" stroke-width="1.2" cx="50" cy="80" r="19"/>
${dots(...C, 18, 21.8, 0.75, 'F')}
<g class="eye">
<path class="T" d="${almond(50, 80, 14, 9.2)}"/>
<g clip-path="url(#eye@)"><g class="iris"><circle class="S sj" stroke-width=".6" cx="50" cy="80" r="6.2"/><circle class="J" cx="50" cy="80" r="2.8"/><circle class="T" cx="48" cy="78" r="1.2"/></g></g>
<path class="N sf" stroke-width="1.2" d="${almond(50, 80, 14, 9.2)}"/>
<path class="N sf" stroke-width=".9" d="M39.6 74.6l-1.8-2.4M44.6 72.2l-.9-2.8M50 71.2V68.4M55.4 72.2l.9-2.8M60.4 74.6l1.8-2.4"/>
</g>
<path class="C sf lid" stroke-width="1.1" d="M36 80Q50 70.8 64 80Q50 89.2 36 80Z"/>
<path class="F" d="${s4(50, 28, 4.2, 1)}${s4(50, 132, 4.2, 1)}${s4(22, 80, 2.4)}${s4(78, 80, 2.4)}"/>
<rect class="N sf" stroke-width="2.2" x="1.6" y="1.6" width="96.8" height="156.8" rx="6"/>
<rect class="N sf2" stroke-width=".7" x="5" y="5" width="90" height="150" rx="4"/>
</svg>`;
  };
  // The reading cloth: velvet in the seal colour, an embroidered border, a fringe.
  const cloth = `<svg class="fo-art" viewBox="0 0 300 170" preserveAspectRatio="none" aria-hidden="true">
<defs>${rg('v', 150, 70, 170, 'color-mix(in srgb, var(--seal) 75%, var(--card2))', 1, [0.6, 0.8])}</defs>
<path style="fill:color-mix(in srgb, var(--seal) 30%, var(--jet))" d="M18 6H282L298 158H2Z"/>
<path fill="url(#v@)" d="M18 6H282L298 158H2Z"/>
<path class="N sf" stroke-width="1.6" d="M27 15H273L286 149H14Z"/>
<path class="N sf2" stroke-width=".8" stroke-dasharray="1 4" d="M33 21H267L278 143H22Z"/>
${[[40, 32], [260, 32], [30, 132], [270, 132]].map(([x, y]) => `<path class="F" d="${s4(x, y, 6, 1.4)}"/>`).join('')}
${Array.from({ length: 29 }, (_, i) => { const x = 6 + i * 10.3; return `<path class="F2" d="M${x} 158V166"/><circle class="F" cx="${x}" cy="167" r="2.4"/>`; }).join('').replace(/<path class="F2" d="([^"]+)"\/>/g, '<path class="N sf2" stroke-width="1.6" d="$1"/>')}
</svg>`;

  // A Moon Task's card: in its window of night sky, a moon waxing as the task
  // fills (k of it lit), and the eye a full moon opens (.eye, shown by CSS).
  const moonFace = k => `<svg class="fo-art" viewBox="0 0 100 160" aria-hidden="true"><defs>${Art.sky('mcSky', 17, 118)}
<clipPath id="mcWin@"><rect x="9" y="17" width="82" height="101" rx="3"/></clipPath>${Art.rg('mcGlow', 50, 60, 40, 'var(--mglow)', 0.55, [0.5, 0.2])}</defs>
<rect class="K" width="100" height="160" rx="7"/>
<rect x="9" y="17" width="82" height="101" rx="3" fill="url(#mcSky@)"/>
<g clip-path="url(#mcWin@)">
<circle class="hl" cx="50" cy="60" r="40" fill="url(#mcGlow@)"/>
<path class="F" d="${s4(20, 28, 2.6)}${s4(80, 34, 2)}${s4(24, 92, 1.6)}${s4(78, 88, 2.4)}"/>
${Art.moon(50, 60, 22, k)}
<g class="eye"><path class="T" d="M36 60Q50 49 64 60Q50 71 36 60Z"/><circle class="S iris" cx="50" cy="60" r="5.6"/><circle class="J" cx="50" cy="60" r="2.4"/><circle class="T" cx="48.4" cy="58.4" r="1"/>
<path class="N sf" stroke-width="1.1" d="M36 60Q50 49 64 60Q50 71 36 60Z"/><path class="N sf" stroke-width=".9" d="M38.6 54.6l-1.6-2.2M44 51.8l-.8-2.6M50 51v-2.8M56 51.8l.8-2.6M61.4 54.6l1.6-2.2"/></g>
${[[38, 96], [50, 100], [62, 96]].map(([x, y]) => `<path class="F2" d="M${x} ${y - 3.4}Q${x + 2.2} ${y} ${x} ${y + 1.2}Q${x - 2.2} ${y} ${x} ${y - 3.4}Z"/>`).join('')}
<path class="J" d="M9 108Q50 101 91 108V118H9Z"/></g>
<rect class="N sf2" stroke-width=".9" x="9" y="17" width="82" height="101" rx="3"/>
</svg>`;

  // ---- So close and Out of lives (loseModal, outOfLives in js/ui.js) ----
  // A face with a window of night sky ('@' made unique later), what is in it inside.
  const skyFace = (inner, defs = '') => `<svg class="fo-art" viewBox="0 0 100 160" aria-hidden="true"><defs>${Art.sky('lsSky', 17, 118)}<clipPath id="lsWin@"><rect x="9" y="17" width="82" height="101" rx="3"/></clipPath>`
    + `<radialGradient id="lShade@" cx=".36" cy=".34" r=".78"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>`
    + `<radialGradient id="lLit@" cx=".34" cy=".3" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>${defs}</defs>`
    + '<rect class="K" width="100" height="160"/><rect x="9" y="17" width="82" height="101" rx="3" fill="url(#lsSky@)"/>'
    + `<g clip-path="url(#lsWin@)">${[[20, 30, 2.4], [80, 26, 2], [70, 48, 1.6], [26, 60, 1.8], [84, 70, 1.4], [16, 92, 1.6]].map(([x, y, r]) => `<path class="F tw" d="${s4(x, y, r)}"/>`).join('')}${inner}</g>`
    + `<rect class="N sf2" stroke-width=".9" x="9" y="17" width="82" height="101" rx="3"/><path class="F" d="${s4(9, 17, 2.6)}${s4(91, 17, 2.6)}"/></svg>`;
  // An orb, lit as on the board; a familiar in its glass bubble.
  const orbAt = (x, y, r, fill) => `<g><circle cx="${x}" cy="${y}" r="${r}" style="fill:${fill}"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#lLit@)"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#lShade@)"/>`
    + `<ellipse cx="${r2(x - r * 0.36)}" cy="${r2(y - r * 0.46)}" rx="${r2(r * 0.32)}" ry="${r2(r * 0.18)}" fill="#fff" opacity=".85" transform="rotate(-28 ${r2(x - r * 0.36)} ${r2(y - r * 0.46)})"/></g>`;
  const bubbleAt = (x, y, r, spirit) => {
    const size = r * 1.55;
    return `<g><circle cx="${x}" cy="${y}" r="${r}" style="fill:color-mix(in srgb, ${spirit.fill} 26%, transparent);stroke:color-mix(in srgb, #fff 70%, transparent);stroke-width:${r2(r * 0.08)}"/>`
      + `<g transform="translate(${r2(x - size / 2)} ${r2(y + r * 0.05 - size / 2)}) scale(${r2(size / 24)})">${Familiars.svg(spirit.icon)}</g>`
      + `<path d="M${r2(x - r * 0.62)} ${r2(y - r * 0.2)}A${r2(r * 0.66)} ${r2(r * 0.66)} 0 0 1 ${r2(x - r * 0.1)} ${r2(y - r * 0.66)}" style="fill:none;stroke:#fff;stroke-opacity:.75;stroke-width:${r2(r * 0.12)};stroke-linecap:round"/></g>`;
  };
  const AT = [[50, 56], [30, 86], [70, 88]];
  // The sky as the level left it: up to three of what is left (familiars in
  // their bubbles, or orbs: things, each { spirit } or { fill }), bobbing;
  // the darkness risen at its foot if that is what ended it.
  const leftFace = (things, danger) => skyFace(things.slice(0, 3).map((t, i) => `<g class="bob" style="--d:${-i * 0.7}s;--t:${2.3 + i * 0.4}s">${t.spirit ? bubbleAt(...AT[i], 15, t.spirit) : orbAt(...AT[i], 11, t.fill)}</g>`).join('')
    + (danger ? '<path style="fill:color-mix(in srgb, var(--jet) 92%, #000)" d="M0 118V96C14 88 22 100 34 94S54 84 66 94 86 88 100 96V118Z"/><path class="wisp" style="stroke-width:3" d="M6 100C18 92 28 104 40 98S62 90 74 98"/>' : ''));
  // The casts Keep going gives, as orbs in a row (fills: the theme's orb colours).
  const castsFace = (n, fills) => skyFace(Array.from({ length: n }, (_, i) => `<g class="bob" style="--d:${-i * 0.4}s;--t:2.4s">${orbAt(r2(50 + (i - (n - 1) / 2) * 15), 66 + (i % 2 ? 8 : -6), 7.5, fills[(i * 2 + 1) % fills.length])}</g>`).join(''));
  // A heart, s wide, centred at (x, y) (the heart icon's shape), glowing.
  const heartD = (x, y, s) => {
    const k = s / 17, P = (px, py) => `${r2(x + (px - 12) * k)} ${r2(y + (py - 13) * k)}`;
    return `M${P(12, 20.5)}C${P(8, 18)} ${P(3.5, 14.2)} ${P(3.5, 9.2)}A${r2(4.6 * k)} ${r2(4.6 * k)} 0 0 1 ${P(12, 6.6)}A${r2(4.6 * k)} ${r2(4.6 * k)} 0 0 1 ${P(20.5, 9.2)}C${P(20.5, 14.2)} ${P(16, 18)} ${P(12, 20.5)}Z`;
  };
  const lifeFace = () => skyFace(`<circle cx="50" cy="66" r="34" fill="url(#lsHeart@)"/><path class="S sj" stroke-width="1.4" d="${heartD(50, 68, 50)}"/><path style="fill:none;stroke:#fff;stroke-opacity:.5;stroke-width:2.2;stroke-linecap:round" d="M36 56A9 9 0 0 1 44 49"/>`,
    Art.rg('lsHeart', 50, 66, 34, 'color-mix(in srgb, var(--foil) 30%, #fff)', 0.7, [0.5, 0.2]));

  return { face: faceSvg, num: name => ARCANA[name]?.num || '', back, cloth, moonFace, leftFace, castsFace, lifeFace };
})();

if (typeof module !== 'undefined') module.exports = { TarotArt };
