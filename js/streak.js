'use strict';
// The Lucky Streak, drawn: a brass candelabrum of three candles on a lacquered
// plinth dressed like the Astral Chest beside it (foil cornice, star studs,
// ball feet, a tarot face for its words). Each win in a row lights a candle,
// left, right, then the tall middle one; at three or more all of them shed
// embers. A loss snuffs them out with a curl of smoke.
//
// Its look is a skin, as the chest's is: STREAK_SKIN below (the drawing) and
// the block marked "Lucky Streak skin" in css/style.css (its colours and its
// moves). The drawing is <svg class="ls-art" viewBox="0 0 128 84.4">, the
// home card's half width and exactly as tall as the chest beside it. Its
// three flames are g.ls-f1-3, in the order they light: .on when lit, .ignite
// as a win lights one, .out as a loss snuffs it. .full on the wrapper,
// span.lucky-streak, at three wins or more. '@' in it stands for an id of its
// own, unique on the page. Colours come only from the theme's variables.

// ==== Lucky Streak skin: the drawing (its CSS is "Lucky Streak skin" in css/style.css) ====
const STREAK_SKIN = (() => {
  const r2 = n => Math.round(n * 100) / 100;
  // A four-pointed star.
  const s4 = (x, y, r, w = r * 0.24) =>
    `M${r2(x)} ${r2(y - r)}L${r2(x + w)} ${r2(y - w)}L${r2(x + r)} ${r2(y)}L${r2(x + w)} ${r2(y + w)}L${r2(x)} ${r2(y + r)}L${r2(x - w)} ${r2(y + w)}L${r2(x - r)} ${r2(y)}L${r2(x - w)} ${r2(y - w)}Z`;
  // The streak icon's flame (js/icons.js 'streak'), its three layers, and its embers:
  // [x, y, r, delay s, duration s, drift px].
  const FLAME = {
    o: 'M12 21.5C8 21.5 5.5 18.8 5.5 15.3C5.5 11 9.5 9 10.1 4C13.7 6.4 14.2 9 14 11C15 10.4 15.8 9.3 16 8C17.6 9.8 18.5 12.2 18.5 14.6C18.5 18.6 15.9 21.5 12 21.5Z',
    mid: 'M12 21.5C9.4 21.5 7.6 19.6 7.6 17.2C7.6 14.2 10.4 12.6 10.9 9C13.4 10.8 13.9 12.8 13.7 14.3C14.4 13.9 15 13.1 15.2 12.2C16.2 13.4 16.6 14.9 16.6 16.6C16.6 19.4 14.8 21.5 12 21.5Z',
    hot: 'M12 21.5C10.7 21.5 9.9 20.6 9.9 19.5C9.9 18.1 11.2 17.4 11.7 15.6C13 16.6 14.1 17.8 14.1 19.4C14.1 20.6 13.2 21.5 12 21.5Z',
  };
  const EMBERS = [[10.4, 4.6, 0.9, 0, 1.3, -3], [15.8, 8.4, 0.8, -0.45, 1.1, 3.5], [12.6, 6.6, 0.85, -0.8, 1.5, 1], [9, 7.4, 0.75, -0.25, 1.2, -4], [14.6, 5.6, 0.75, -1, 1.4, 2]];
  // Moves a point of the 24-unit icon to a flame standing on (x, y), h tall.
  const place = (x, y, h) => {
    const s = h / 17.5;
    return (px, py) => [r2(x + (px - 12) * s), r2(y + (py - 21.5) * s)];
  };
  const movePath = (d, f) => d.replace(/(-?\d*\.?\d+)\s+(-?\d*\.?\d+)/g, (_, a, b) => f(+a, +b).join(' '));
  // One flame, its base on (x, y), h tall; d: its lick's delay, so flames side by side don't lick in step.
  const flame = (x, y, h, d) => {
    const f = place(x, y, h), s = h / 17.5, o = `style="transform-origin:${r2(x)}px ${r2(y)}px"`;
    return `<g class="ls-flw" style="transform-origin:${r2(x)}px ${r2(y)}px;--d:${d}">`
      + `<path class="o" ${o} d="${movePath(FLAME.o, f)}"/>`
      + `<path class="mid" ${o} d="${movePath(FLAME.mid, f)}"/>`
      + `<path class="hot" ${o} d="${movePath(FLAME.hot, f)}"/>`
      + EMBERS.map(([ex, ey, r, e, u, dx]) => { const [cx, cy] = f(ex, ey); return `<circle class="em" cx="${cx}" cy="${cy}" r="${r2(r * s)}" style="--e:${e}s;--u:${u}s;--dx:${dx}px"/>`; }).join('')
      + '</g>';
  };
  // Light around a flame (unseen until it is lit), and the flash as it catches.
  const glow = (x, y, r, cls = 'ls-glow') => `<circle class="${cls}" cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" fill="url(#lsGlow@)"/>`;
  // Two wisps of smoke rising from (x, y) when the flame is snuffed.
  const smoke = (x, y, k) => `<path class="ls-smoke" pathLength="30" d="M${r2(x)} ${r2(y)}c${r2(-2.2 * k)} ${r2(-3 * k)} ${r2(2.4 * k)} ${r2(-5.5 * k)} 0 ${r2(-8.5 * k)}s${r2(-2.2 * k)} ${r2(-5 * k)} ${r2(0.6 * k)} ${r2(-9 * k)}"/>`
    + `<path class="ls-smoke s2" pathLength="30" d="M${r2(x + 0.6 * k)} ${r2(y - k)}c${r2(2.2 * k)} ${r2(-2.6 * k)} ${r2(-1.8 * k)} ${r2(-5 * k)} ${r2(0.8 * k)} ${r2(-7.8 * k)}s${r2(2.4 * k)} ${r2(-3.6 * k)} 0 ${r2(-7 * k)}"/>`;
  // Star sparks thrown out as a flame catches: [dx, dy, r, delay ms].
  const SPARKS = [[-7, -6, 1.3, 0], [6, -8, 1.4, 40], [-2, -11, 1.1, 90], [8, -2, 1, 60], [-8, 0, 1, 120]];
  const sparks = (x, y, k) => SPARKS.map(([dx, dy, r, sd]) =>
    `<path class="ls-spark" style="transform-origin:${r2(x)}px ${r2(y)}px;--dx:${r2(dx * k)}px;--dy:${r2(dy * k)}px;--sd:${sd}ms" d="${s4(x, y, r * Math.max(0.8, k * 0.9))}"/>`).join('');
  // A flame's whole group: i is its place in the order they light (1-3).
  const fgroup = (i, x, y, h, g) => {
    const k = Math.min(1.3, h / 13), gy = h * 0.45;
    return `<g class="ls-f ls-f${i}">${glow(x, y - gy, g)}${glow(x, y - gy, h * 0.9, 'ls-flash')}`
      + flame(x, y, h, `${-(i - 1) * 0.5}s`) + smoke(x, y - h * 0.25, k) + sparks(x, y - h * 0.35, k) + '</g>';
  };
  // Three candles: [x, cup y, candle top y, flame height, the order it lights].
  const C = [[30, 23, 11.5, 12.5, 1], [98, 23, 11.5, 12.5, 2], [64, 17.6, 6.4, 13, 3]];
  const candle = ([x, cup, top]) =>
    `<rect class="wax" x="${x - 3.8}" y="${top}" width="7.6" height="${r2(cup - top)}" rx=".8"/>`
    + `<rect class="waxd" x="${x + 1.2}" y="${r2(top + 0.6)}" width="2" height="${r2(cup - top - 0.9)}"/>`
    + `<path class="wax" style="stroke-width:.5" d="M${x - 3.8} ${r2(top + 0.8)}Q${x - 3.8} ${r2(top + 4.6)} ${x - 2.6} ${top + 5}Q${x - 1.6} ${r2(top + 4.2)} ${x - 1.8} ${r2(top + 0.8)}Z"/>`
    + `<path class="m" d="M${x - 7} ${cup}H${x + 7}L${x + 5.2} ${cup + 2.6}H${x - 5.2}Z"/>`
    + `<path class="wick" d="M${x} ${top}V${r2(top - 1.6)}"/>`;
  // A small foil motif for the plinth's panel, shown when the drawing stands
  // alone without its words (the win screen).
  const motif = (cx, cy) => `<g class="ls-solo"><path class="m" style="stroke-width:.4" d="${s4(cx, cy, 4.2, 1)}"/>`
    + `<path class="m" style="stroke:none" d="${s4(cx - 10, cy, 1.9, 0.5)}${s4(cx + 10, cy, 1.9, 0.5)}"/>`
    + `<path class="ln" style="stroke-width:.5" d="M${cx - 30} ${cy}H${cx - 14}M${cx + 14} ${cy}H${cx + 30}"/></g>`;
  const svg = '<svg class="ls-art ls-candelabrum" viewBox="0 0 128 84.4">'
    + '<defs><radialGradient id="lsGlow@" cx="0.5" cy="0.5" r="0.5"><stop offset="0" style="stop-color:var(--lsLight);stop-opacity:.9"/>'
    + '<stop offset="0.4" style="stop-color:var(--lsLight);stop-opacity:.35"/><stop offset="1" style="stop-color:var(--lsLight);stop-opacity:0"/></radialGradient></defs>'
    // The plinth: ball feet, lacquer, foil sides and studs, the tarot-face panel.
    + '<ellipse class="sh" cx="64" cy="83.4" rx="60" ry="1.2"/>'
    + '<circle class="m" cx="12.5" cy="81.4" r="2.4"/><circle class="m" cx="115.5" cy="81.4" r="2.4"/>'
    + '<rect class="w" x="6" y="34" width="116" height="46" rx="1"/>'
    + '<path class="m" style="stroke-width:.5" d="M6 34H10.6V80H6ZM117.4 34H122V80H117.4Z"/>'
    + `<path class="lt" style="opacity:.75" d="${s4(8.3, 42, 1.1)}${s4(8.3, 72, 1.1)}${s4(119.7, 42, 1.1)}${s4(119.7, 72, 1.1)}"/>`
    + '<rect class="plaque" x="13.4" y="37" width="101.2" height="40.4" rx="1.2"/>'
    + '<rect class="fr" x="15.4" y="39" width="97.2" height="36.4" rx=".6"/>'
    + `<path class="m" style="stroke:none" d="${s4(19, 42.6, 1.7, 0.4)}${s4(109, 42.6, 1.7, 0.4)}${s4(19, 71.8, 1.7, 0.4)}${s4(109, 71.8, 1.7, 0.4)}"/>`
    + motif(64, 57)
    + '<path class="m" d="M4 78.6H124L125.6 81H2.4Z"/>'
    + '<path class="m" d="M2 30H126L123.6 34.4H4.4Z"/>'
    + '<path class="hl" style="stroke-opacity:.5;stroke-width:.6" d="M4.4 31.1H123.6"/>'
    // The candelabrum: its foot, two curling arms, the stem, the candles and their flames.
    + '<path class="m" d="M51 30C53.5 25.8 74.5 25.8 77 30Z"/>'
    + '<path class="arm" d="M63 26C55 31.2 35.5 31 30 24.4M65 26C73 31.2 92.5 31 98 24.4"/>'
    + '<path class="arm a2" d="M63 26C55 31.2 35.5 31 30 24.4M65 26C73 31.2 92.5 31 98 24.4"/>'
    + '<path class="ln" style="stroke-width:.8" d="M45.6 28.6c-2.2 1.8-4.8.2-3.4-1.7M82.4 28.6c2.2 1.8 4.8.2 3.4-1.7"/>'
    + '<rect class="m" x="61.8" y="19" width="4.4" height="9"/>'
    + '<ellipse class="m" cx="64" cy="23.4" rx="3.3" ry="2.3"/>'
    + C.map(candle).join('')
    + C.map(([x, , top, fh, i]) => fgroup(i, x, r2(top - 1.3), fh, 12.5)).join('')
    + '</svg>';
  return { svg };
})();

const LuckyStreak = {
  uid: 0,

  // The drawing, lit up to tier (0-3): span.lucky-streak.
  node(tier = 0) {
    const wrap = document.createElement('span');
    wrap.className = 'lucky-streak';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = STREAK_SKIN.svg.replaceAll('@', `-ls${++LuckyStreak.uid}`);
    this.set(wrap, tier);
    return wrap;
  },

  flames: wrap => [1, 2, 3].map(i => wrap.querySelector(`.ls-f${i}`)),

  // Flames 1..tier lit, at rest; three or more shed embers.
  set(wrap, tier) {
    this.flames(wrap).forEach((f, i) => { f.classList.remove('ignite', 'out'); f.classList.toggle('on', i < tier); });
    wrap.classList.toggle('full', tier >= 3);
  },

  // A win lights flame i (1-3): it catches with a flash and a spray of sparks.
  ignite(wrap, i) {
    const f = this.flames(wrap)[i - 1];
    if (!f) return;
    f.classList.remove('ignite', 'out');
    void f.getBoundingClientRect();
    f.classList.add('on');
    if (!U.reducedMotion()) {
      f.classList.add('ignite');
      setTimeout(() => f.classList.remove('ignite'), 1000);
    }
    if (i >= 3) wrap.classList.add('full');
  },

  // A loss: every lit flame gutters out and smoke curls up from its wick.
  snuff(wrap) {
    const lit = this.flames(wrap).filter(f => f.classList.contains('on'));
    wrap.classList.remove('full');
    if (U.reducedMotion() || !lit.length) { this.set(wrap, 0); return; }
    lit.forEach(f => f.classList.add('out'));
    setTimeout(() => lit.forEach(f => f.classList.remove('on')), 1150);
    setTimeout(() => lit.forEach(f => f.classList.remove('out')), 3000);
  },
};

if (typeof module !== 'undefined') module.exports = { LuckyStreak, STREAK_SKIN };
