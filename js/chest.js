'use strict';
// The Astral Chest, drawn and opened: the chest campaign stars fill, on the
// home screen and the win screen (js/ui.js), and in the Star Race's Together
// window when a reward holds one.
//
// Its look is a skin, made to be swapped whole: CHEST_SKIN below (the
// drawing) and the block marked "Astral Chest skin" in css/style.css (its
// colours and its moves). A skin keeps to this contract:
//   - The drawing is <svg class="ac-art" viewBox="0 0 64 64">, the chest low
//     in the box, with room above it for the lid to swing and light to burst.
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
// A placeholder until the chosen skin: an engraved chest in the style of the
// drawn icons, a domed lid with foil bands and a star clasp, hinged at its
// back left corner so the lid swings up and open.
const CHEST_SKIN = '<svg class="ac-art" viewBox="0 0 64 64">'
  + '<g class="ac-back"><path d="M11 34l3.5-5.5h35L53 34z"/></g>'
  + '<g class="ac-glow"><path class="ray" d="M32 33L17 3h8.5zM32 33l-4.5-31h9zM32 33l7-30h8.5zM32 33L5 15l5-4.5zM32 33L54 10.5l5 4.5z"/><ellipse class="core" cx="32" cy="31" rx="15" ry="5.5"/></g>'
  + '<g class="ac-body"><rect x="9" y="34" width="46" height="22" rx="2.5"/>'
  + '<path class="band" d="M16 34h4.5v22H16zM43.5 34H48v22h-4.5z"/>'
  + '<path class="k" d="M21.5 40.5h22M21.5 46h22M21.5 51.5h22M10.5 45h5.5M48 45h5.5"/></g>'
  + '<g class="ac-lid"><path d="M9 34v-5c0-6.5 10-11 23-11s23 4.5 23 11v5z"/>'
  + '<path class="band" d="M16 34V20.9l4.5-1.5V34zM43.5 34V19.4l4.5 1.5V34z"/>'
  + '<path class="l" d="M9 30.5h46"/><path class="k" d="M21.5 25.5c3-1.6 6.5-2.4 10.5-2.4s7.5.8 10.5 2.4"/>'
  + `<path class="f" d="${star4(32, 26.4, 2.6, 0.7)}"/></g>`
  + `<g class="ac-lock"><path class="a" d="M27.5 31h9v7l-4.5 4-4.5-4z"/><path class="f" d="${star4(32, 36, 3.2, 0.8)}"/></g>`
  + '<g class="ac-fx"><path class="seam" d="M12 34h40"/>'
  + [[-17, -15, 0], [15, -19, 40], [-6, -25, 90], [22, -8, 130], [-23, -4, 60], [5, -27, 160]]
    .map(([x, y, d]) => `<path class="sp" style="--x:${x}px;--y:${y}px;--d:${d}ms" d="${star4(32, 30, 3.2, 0.7)}"/>`).join('')
  + '</g></svg>';

const AstralChest = {
  uid: 0,

  // A chest: state '' (filling), 'ready' (full) or 'open'.
  node(state = '') {
    const wrap = document.createElement('span');
    wrap.className = 'astral-chest';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = CHEST_SKIN.includes('@') ? CHEST_SKIN.replaceAll('@', `-ac${++AstralChest.uid}`) : CHEST_SKIN;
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
