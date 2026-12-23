'use strict';
// The Astral Chest, drawn and opened: the chest campaign stars fill, on the
// home screen and the win screen (js/ui.js), and in the Star Race's Together
// window when a reward holds one.
//
// Its look is a skin, made to be swapped whole: CHEST_SKIN below (the
// drawing) and the block marked "Astral Chest skin" in css/style.css (its
// colours and its moves). A skin keeps to this contract:
//   - CHEST_SKIN holds two drawings: card, for the home card, and solo,
//     for the chest on its own everywhere else. They may be the same. Each
//     is <svg class="ac-art" viewBox="0 0 64 64">, the chest low in the box,
//     with room above it for the lid to swing and light to burst. The CSS
//     may dress the home card itself (.prog-card.chest) around its chest.
//     '@' in it stands for an id of its own (a gradient, a clip path),
//     unique on the page, as in js/icons.js.
//   - Its parts are groups: g.ac-back (the inside and its back wall,
//     optional), g.ac-glow (the light inside, unseen until it opens),
//     g.ac-body, g.ac-lid, g.ac-lock (which gives way first) and g.ac-fx (the
//     skin's own extras, optional).
//   - The lid turns about --ac-hinge, a point in the box that the skin sets
//     (e.g. 32px 24px; transform-box: view-box). Its height is taken as the
//     chest's mouth, where the rewards come out (AstralChest.mouth).
//   - The state is a class on the wrapper, span.astral-chest: none while it
//     fills, .ready when full (a loop, waiting), .opening (plays once) and
//     .open (resting open). .open must look right with no animation at all:
//     with reduced motion the chest goes straight there.
//   - The opening, in time from its start: a rattle, the lock giving way at
//     --ac-lock-at (500ms), the lid opening at --ac-lid-at (750ms, done by
//     1150ms), light and star sparks from --ac-burst-at (900ms), the rewards
//     rising from the mouth at --ac-rise-at (1200ms), and all of it over by
//     --ac-end (2200ms, .opening then turns to .open). A skin can retime it
//     by setting these on .astral-chest; the code here follows them.
//   - Colours come only from the theme's variables (--foil, --foil2, --seal,
//     --card, --card2, --jet, --text, --rule…) and white or black, so the
//     chest is printed in the player's theme (js/themes.js).

// ==== Astral Chest skin: the drawing (its CSS is "Astral Chest skin" in css/style.css) ====
// The Arcana Coffer: a long, low coffer in lacquer and foil, dressed like a
// tarot card, whose lock is a sleeping eye in a sun. It is drawn twice:
//   card  the home card's chest, the card's full width (the card is the
//         chest). Its front is a tarot card's face, left bare for the card's
//         own name plate, count and bar, which the skin's CSS sets over it;
//         its lock is the eye on the lid.
//   solo  everywhere else it shows on its own (the win screen, the race's
//         Together window): the same coffer, its front a black panel with the
//         eye in a sun on it, which is its lock, and stays when the lid opens.
// The lid opens by folding its outside away to a line at the hinge while its
// inside, a Sun with long rays, unfolds up from it.
const CHEST_SKIN = (() => {
  const r2 = n => Math.round(n * 100) / 100;
  // A point at radius r from (cx, cy), deg clockwise from straight up.
  const pol = (cx, cy, r, deg) => [r2(cx + r * Math.sin(deg * Math.PI / 180)), r2(cy - r * Math.cos(deg * Math.PI / 180))];
  // A four-pointed star (not js/icons.js's star4: its waist is finer).
  const s4 = (x, y, r, w = r * 0.24) =>
    `M${r2(x)} ${r2(y - r)}L${r2(x + w)} ${r2(y - w)}L${r2(x + r)} ${r2(y)}L${r2(x + w)} ${r2(y + w)}L${r2(x)} ${r2(y + r)}L${r2(x - w)} ${r2(y + w)}L${r2(x - r)} ${r2(y)}L${r2(x - w)} ${r2(y - w)}Z`;
  // Light fading out from (cx, cy); mid: [offset, opacity] on the way.
  const glow = (id, cx, cy, r, color = 'var(--acLight)', o0 = 1, mid = null) =>
    `<radialGradient id="${id}@" gradientUnits="userSpaceOnUse" cx="${cx}" cy="${cy}" r="${r}">`
    + `<stop offset="0" style="stop-color:${color};stop-opacity:${o0}"/>`
    + (mid ? `<stop offset="${mid[0]}" style="stop-color:${color};stop-opacity:${mid[1]}"/>` : '')
    + `<stop offset="1" style="stop-color:${color};stop-opacity:0"/></radialGradient>`;
  // Star sparks that fly out from (cx, cy) as it opens: [dx, dy, r, delay ms, spin deg].
  const sparks = (cx, cy, list) => list.map(([dx, dy, r, sd = 0, dr = 90]) =>
    `<path class="ac-spark" d="${s4(cx, cy, r)}" style="--dx:${dx}px;--dy:${dy}px;--sd:${sd}ms;--dr:${dr}deg"/>`).join('');
  // A sun's spokes about (cx, cy), long and short by turns.
  const spokes = (cx, cy, n, r0, rLong, rShort) => Array.from({ length: n }, (_, i) => {
    const a = pol(cx, cy, r0, (i * 360) / n), b = pol(cx, cy, i % 2 ? rShort : rLong, (i * 360) / n);
    return `M${a.join(' ')}L${b.join(' ')}`;
  }).join('');
  // An eye, w wide each side and h tall.
  const eye = (cx, cy, w, h) => `M${r2(cx - w)} ${cy}Q${cx} ${r2(cy - h)} ${r2(cx + w)} ${cy}Q${cx} ${r2(cy + h)} ${r2(cx - w)} ${cy}Z`;
  // The Sun card's rays, straight and wavy by turns, wide enough to cross the whole chest.
  const C = [32, 33];
  const straight = [-62, -21, 21, 62].map(a => `M${pol(...C, 3, a - 6).join(' ')}L${pol(...C, 34, a).join(' ')}L${pol(...C, 3, a + 6).join(' ')}Z`).join('');
  const wavy = [-84, -42, 0, 42, 84].map(a => {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const [x, y] = pol(...C, 5 + i * 2.3, a), off = Math.sin(i * 1.3) * 1.6;
      pts.push(`${r2(x + Math.cos(a * Math.PI / 180) * off)} ${r2(y + Math.sin(a * Math.PI / 180) * off)}`);
    }
    return `M${pts.join('L')}`;
  }).join('');
  const L = [32, 30.2]; // the card's lock, on the lid
  const E = [32, 48.7]; // the solo chest's lock, on its panel
  const draw = solo => `<svg class="ac-art ac-arcana${solo ? ' ac-arcana-solo' : ''}" viewBox="0 0 64 64">`
    + `<defs>${glow('acArcRay', 32, 33, 34, 'var(--acLight)', 0.95)}${glow('acArcHalo', 32, 31, 26)}${glow('acArcMouth', 32, 38, 30, 'var(--acLight)', 1, [0.55, 0.5])}${solo ? '' : glow('acArcFace', 32, 49, 26, 'var(--foil)', 0.16)}</defs>`
    // Inside, behind: its back wall, and treasure heaped in it.
    + '<g class="ac-back"><path class="n" d="M2.2 37.4L5.6 29H58.4L61.8 37.4Z"/><path class="wd" d="M5.6 29H58.4L59.2 31.2H4.8Z"/>'
    + '<path class="m" d="M12 37a2.6 1.3 0 0 1 5.2 0ZM19.4 36.6a2.8 1.5 0 0 1 5.6 0ZM27.4 36.8a2.8 1.4 0 0 1 5.6 0ZM35.2 36.5a2.8 1.5 0 0 1 5.6 0ZM43.4 36.8a2.6 1.3 0 0 1 5.2 0ZM50.4 37a2.4 1.2 0 0 1 4.8 0Z"/></g>'
    // The lid: its outside (.lo), stars along its band; its inside (.li), the Sun.
    + '<g class="ac-lid"><g class="lo">'
    + '<path class="wl" style="stroke:var(--acLine);stroke-width:.8;stroke-linejoin:round" d="M5 21H59L62.5 24.5H1.5Z"/>'
    + '<path class="w" style="stroke-width:.8" d="M1.5 24.5H62.5V35.5H1.5Z"/>'
    + (solo
      ? '<path class="acframe" d="M5 26.9H59M5 33.1H59"/>'
        + `<path class="lt" d="${[7, 12.5, 18, 23.5, 40.5, 46, 51.5, 57].map((x, i) => s4(x, 30, i % 2 ? 0.85 : 1.3, 0.3)).join('')}"/>`
        + '<path class="m" style="stroke:none" d="M33.4 28.15A1.9 1.9 0 1 0 33.4 31.85A1.5 1.5 0 1 1 33.4 28.15Z"/>'
      : '<path class="acframe" d="M5 26.9H24.6M39.4 26.9H59M5 33.1H24.6M39.4 33.1H59"/>'
        + `<path class="lt" d="${[7, 12.5, 18, 46, 51.5, 57].map((x, i) => s4(x, 30, i % 2 ? 0.85 : 1.3, 0.3)).join('')}"/>`)
    + '<path class="m" style="stroke-width:.4" d="M1.5 24.5H62.5V25.6H1.5ZM1.5 34.3H62.5V35.5H1.5Z"/>'
    + '<path class="m" style="stroke-width:.4" d="M1.5 25.6H5.4L1.5 29.5ZM62.5 25.6H58.6L62.5 29.5Z"/>'
    + '</g><g class="li">'
    + '<path class="wd" style="stroke:var(--acLine);stroke-width:.7" d="M1.5 29V14.4Q1.5 13 3 13H61Q62.5 13 62.5 14.4V29Z"/>'
    + '<path class="w" style="stroke:none" d="M4.5 27.8V15.8H59.5V27.8Z"/>'
    + '<rect class="acframe" x="6.4" y="17.1" width="51.2" height="9.4" rx=".6"/>'
    + `<path class="ln" style="stroke-width:.55" d="${spokes(32, 21.8, 16, 3.5, 5.6, 4.7)}"/>`
    + '<path class="ln" style="stroke-width:.45;stroke:var(--acMetalD)" d="M24.4 21.8H11.4M39.6 21.8H52.6M25 19.6L14 18.6M39 19.6L50 18.6M25 24L14 25M39 24L50 25"/>'
    + `<path class="lt" d="${s4(10, 21.8, 1.3, 0.35)}${s4(54, 21.8, 1.3, 0.35)}${s4(8.4, 18.9, 0.7)}${s4(55.6, 18.9, 0.7)}${s4(8.4, 24.7, 0.7)}${s4(55.6, 24.7, 0.7)}"/>`
    + `<circle class="m" cx="32" cy="21.8" r="${solo ? 2.6 : 3.2}"/>`
    + (solo ? '' : `<path class="eye" d="${eye(32, 21.8, 2.6, 2.4)}"/><circle class="g" cx="32" cy="21.8" r="1.05"/><circle class="j" cx="32" cy="21.8" r=".45"/>`)
    + '<path class="m" style="stroke-width:.4" d="M1.5 13H62.5V14.3H1.5ZM1.5 27.8H62.5V29H1.5Z"/>'
    + '</g></g>'
    // The light inside: the Sun card's rays, a halo, the glow at the mouth.
    + `<g class="ac-glow"><g class="rays"><path d="${straight}" fill="url(#acArcRay@)"/><path class="wv" d="${wavy}" stroke="url(#acArcRay@)"/></g>`
    + '<ellipse cx="32" cy="31" rx="30" ry="12" fill="url(#acArcHalo@)"/><path d="M3 37.4L6.2 29.6H57.8L61 37.4Z" fill="url(#acArcMouth@)"/></g>'
    // The box: ball feet, foil sides, and its front.
    + '<g class="ac-body"><ellipse class="sh" cx="32" cy="63.2" rx="30" ry="1.2"/>'
    + '<circle class="m" cx="6.6" cy="61.4" r="1.7"/><circle class="m" cx="57.4" cy="61.4" r="1.7"/>'
    + '<rect class="w" style="stroke-width:.8" x="1.5" y="37.4" width="61" height="23" rx=".8"/>'
    + (solo
      ? '<rect class="acpanel" x="7.2" y="39.9" width="49.6" height="17.8" rx="1"/>'
        + `<path class="ln" style="stroke-width:.8" d="${spokes(...E, 12, 5.8, 8.1, 7.1)}"/>`
        + `<path class="lt" style="opacity:.7" d="${s4(11.8, 43.6, 1.1)}${s4(52.2, 43.6, 1.1)}${s4(11.8, 54, 0.85)}${s4(52.2, 54, 0.85)}"/>`
      : '<rect class="plaque" x="5.4" y="39.5" width="53.2" height="18.8" rx="1.2"/>'
        + '<rect x="5.4" y="39.5" width="53.2" height="18.8" rx="1.2" fill="url(#acArcFace@)"/>'
        + '<rect class="acframe" x="6.9" y="41" width="50.2" height="15.8" rx=".6"/>'
        + `<path class="m" style="stroke:none" d="${s4(9.3, 43.4, 1.3, 0.32)}${s4(54.7, 43.4, 1.3, 0.32)}${s4(9.3, 54.4, 1.3, 0.32)}${s4(54.7, 54.4, 1.3, 0.32)}"/>`)
    + '<path class="m" style="stroke-width:.4" d="M1.5 37.4H4V60.4H1.5ZM60 37.4H62.5V60.4H60Z"/>'
    + '<path class="m" style="stroke-width:.4" d="M1.5 35.5H62.5V37.6H1.5Z"/>'
    + '<path class="hl" style="stroke-opacity:.5;stroke-width:.6" d="M2.4 36.4H61.6"/></g>'
    // The lock: the eye in a sun, asleep, with its lid (.eyelid) and lashes.
    + '<g class="ac-lock">'
    + (solo
      ? `<path class="eye" d="${eye(...E, 6.2, 5.3)}"/>`
        + `<g class="iris"><circle class="g" cx="${E[0]}" cy="${E[1]}" r="2.4"/><circle class="j" cx="${E[0]}" cy="${E[1]}" r="1"/><circle cx="32.8" cy="47.9" r=".5" fill="#fff"/></g>`
        + `<path class="eyelid" d="${eye(...E, 6.5, 5.6)}"/>`
        + '<path class="lash" d="M29.4 51L28.6 52.4M32 51.7V53.3M34.6 51L35.4 52.4"/>'
      : `<path class="ln" style="stroke-width:.7" d="${spokes(...L, 12, 4.7, 6.7, 5.8)}"/>`
        + `<circle class="m" cx="${L[0]}" cy="${L[1]}" r="4.5"/>`
        + `<path class="eye" d="${eye(...L, 3.7, 3.3)}"/>`
        + `<g class="iris"><circle class="g" cx="${L[0]}" cy="${L[1]}" r="1.5"/><circle class="j" cx="${L[0]}" cy="${L[1]}" r=".65"/><circle cx="32.5" cy="29.7" r=".32" fill="#fff"/></g>`
        + `<path class="eyelid" d="${eye(...L, 3.9, 3.5)}"/>`
        + '<path class="lash" d="M29.6 31.4L29.1 32.3M32 31.9V33M34.4 31.4L34.9 32.3"/>')
    + '</g>'
    // Light at the lid's edge while it waits, and the sparks it throws.
    + `<g class="ac-fx"><path class="seam" d="${solo ? 'M2.2 35.5H61.8' : 'M2.2 35.5H25.2M38.8 35.5H61.8'}"/>`
    + sparks(32, 32, [[-28, -18, 2.2, 0, 150], [26, -22, 2.4, 40], [-8, -28, 1.8, 80, -120], [12, -30, 1.6, 120], [-30, -4, 1.6, 60, 200], [30, -6, 1.7, 100, -160], [-18, -26, 1.4, 160], [18, -12, 1.3, 200], [0, -30, 1.5, 140]])
    + '</g></svg>';
  return { card: draw(false), solo: draw(true) };
})();

const AstralChest = {
  uid: 0,

  // A chest: state '' (filling), 'ready' (full) or 'open'. card: the home
  // card's own drawing (see CHEST_SKIN); otherwise the chest on its own.
  node(state = '', { card = false } = {}) {
    const svg = card ? CHEST_SKIN.card : CHEST_SKIN.solo;
    const wrap = document.createElement('span');
    wrap.className = 'astral-chest';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = svg.replaceAll('@', `-ac${++AstralChest.uid}`);
    this.set(wrap, state);
    return wrap;
  },

  set(wrap, state) {
    wrap.classList.remove('ready', 'opening', 'open');
    if (state) wrap.classList.add(state);
  },

  // When a phase starts, in ms: the skin's time (--ac-lid-at…), or else the contract's.
  at(wrap, name, ms) {
    const v = getComputedStyle(wrap).getPropertyValue(name).trim();
    const n = parseFloat(v);
    if (!Number.isFinite(n)) return ms;
    return /\ds$/.test(v) && !v.endsWith('ms') ? n * 1000 : n;
  },

  // Open it, once. It rattles, its lock gives way, the lid opens (onLid: the
  // moment for its sound) and light bursts out; the promise resolves when the
  // rewards should rise from it, and the chest rests open. With fast (a tap
  // asking for everything now) or reduced motion it is open at once: nothing
  // here waits for an animation to end, as one cut short may never say so.
  open(wrap, { fast = false, onLid } = {}) {
    if (wrap.ac || wrap.classList.contains('open')) return Promise.resolve();
    if (fast || U.reducedMotion()) {
      this.set(wrap, 'open');
      onLid?.();
      return Promise.resolve();
    }
    this.set(wrap, 'opening');
    return new Promise(done => {
      const o = wrap.ac = { onLid, done };
      const lid = () => { o.onLid = null; onLid?.(); };
      o.timers = [
        setTimeout(lid, this.at(wrap, '--ac-lid-at', 750)),
        setTimeout(done, this.at(wrap, '--ac-rise-at', 1200)),
        setTimeout(() => { wrap.ac = null; this.set(wrap, 'open'); }, this.at(wrap, '--ac-end', 2200)),
      ];
    });
  },

  // An opening under way, finished now: open, its sound played, its promise kept.
  finish(wrap) {
    const o = wrap.ac;
    if (!o) return;
    wrap.ac = null;
    o.timers.forEach(clearTimeout);
    o.onLid?.();
    this.set(wrap, 'open');
    o.done();
  },

  // The chest's mouth on the page, where its rewards come out: the middle of
  // the box, at the height of the lid's hinge.
  mouth(wrap) {
    const art = wrap.querySelector('.ac-art'), lid = wrap.querySelector('.ac-lid');
    const r = art.getBoundingClientRect();
    const y = (lid ? getComputedStyle(lid).getPropertyValue('--ac-hinge') : '').trim().split(/\s+/)[1] || '';
    const n = parseFloat(y);
    const units = !Number.isFinite(n) ? 32 : y.endsWith('%') ? n * 0.64 : n;
    return { x: r.left + r.width / 2, y: r.top + (units / 64) * r.height };
  },
};

if (typeof module !== 'undefined') module.exports = { AstralChest, CHEST_SKIN };
