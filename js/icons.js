'use strict';
// The drawn icon set: engraved line icons on a 24-unit grid, in place of the
// emoji the interface used to show. Each icon takes its colours from the
// theme (see .ic in css/style.css), so it changes with the theme like the
// rest of the cards:
//   (no class) a body: card fill, foil line
//   .l  a line only        .a  the seal colour (a body to notice)
//   .f  solid foil         .k  a fine black engraving cut
//   .j  solid black        .c  the text colour (sits in a line of text)
// Text given to U.el() passes through Icons.nodes(), so writing '✨ +25'
// shows the stardust icon. Only the emoji in EMOJI are swapped: theme glyphs,
// zodiac signs and sigils are left alone (use U.el's `plain` for those).
//
// The theme familiars (js/familiars.js) are icons too, but in their own
// colours. They have no emoji: Icons.mark('owl') puts one in a line of text.

// A four-pointed star at (x, y), outer radius r, waist w.
const star4 = (x, y, r, w = r * 0.22) =>
  `M${x} ${y - r}L${x + w} ${y - w}L${x + r} ${y}L${x + w} ${y + w}L${x} ${y + r}L${x - w} ${y + w}L${x - r} ${y}L${x - w} ${y - w}z`;
const round1 = n => Math.round(n * 100) / 100;
const polar = (r, deg, cx = 12, cy = 12) => [round1(cx + r * Math.sin(deg * Math.PI / 180)), round1(cy - r * Math.cos(deg * Math.PI / 180))];
// Lines from radius r0 to r1 at n even angles, starting at `from` degrees.
const spokes = (n, r0, r1, from = 0) => Array.from({ length: n }, (_, i) => {
  const a = from + (i * 360) / n;
  return `M${polar(r0, a).join(' ')}L${polar(r1, a).join(' ')}`;
}).join('');
// A many-pointed burst (sunflower petals): n points between radii r0 and r1.
const burst = (n, r0, r1) => Array.from({ length: n * 2 }, (_, i) => `${i ? 'L' : 'M'}${polar(i % 2 ? r0 : r1, (i * 180) / n).join(' ')}`).join('') + 'z';
// A five-lobed blossom: arcs bulging out between points on radius r.
const blossom = (r, lobe) => {
  const pts = Array.from({ length: 5 }, (_, i) => polar(r, i * 72 - 36));
  return `M${pts[0].join(' ')}` + pts.map((_, i) => `A${lobe} ${lobe} 0 1 1 ${pts[(i + 1) % 5].join(' ')}`).join('') + 'z';
};
// An eclipse's corona: sixteen spikes, long and short by turns.
const corona = () => Array.from({ length: 32 }, (_, i) => {
  const r = i % 2 ? 7.4 : i % 4 ? 9.6 : 11.4;
  return `${i ? 'L' : 'M'}${polar(r, (i * 360) / 32).join(' ')}`;
}).join('') + 'z';
// A six-armed snowflake: arms with a chevron near each tip.
const snowflake = () => Array.from({ length: 6 }, (_, i) => {
  const a = i * 60, tip = polar(9.5, a), base = polar(6, a);
  return `M12 12L${tip.join(' ')}M${polar(8.2, a - 28).join(' ')}L${base.join(' ')}L${polar(8.2, a + 28).join(' ')}`;
}).join('');

// A pointy-topped hexagon of corner radius r.
const hexagon = (r, cx = 12, cy = 12) => Array.from({ length: 6 }, (_, i) => `${i ? 'L' : 'M'}${polar(r, i * 60, cx, cy).join(' ')}`).join('') + 'z';
// n thorns round a ring, each a narrow triangle from radius r0 out to r1.
const thornsAround = (n, r0, r1, from = 0, w = 7) => Array.from({ length: n }, (_, i) => {
  const a = from + (i * 360) / n;
  return `M${polar(r0, a - w).join(' ')}L${polar(r1, a + 4).join(' ')}L${polar(r0, a + w).join(' ')}z`;
}).join('');
// n dots of radius size round a ring of radius r.
const dotsAround = (n, r, size, cls = 'f', from = 0) => Array.from({ length: n }, (_, i) => {
  const [x, y] = polar(r, from + (i * 360) / n);
  return `<circle class="${cls}" cx="${x}" cy="${y}" r="${size}"/>`;
}).join('');
// Spokes round a point other than the middle.
const spokesAt = (n, r0, r1, cx, cy, from = 0) => Array.from({ length: n }, (_, i) => {
  const a = from + (i * 360) / n;
  return `M${polar(r0, a, cx, cy).join(' ')}L${polar(r1, a, cx, cy).join(' ')}`;
}).join('');

// The pointing hand of the aim hint (js/game.js draws it on the board too):
// its fingertip is at (9.5, 2.4).
const HAND = {
  body: 'M7.9 13V4a1.6 1.6 0 0 1 3.2 0v6.2l.2-1a1.5 1.5 0 0 1 2.9.5v1.2a1.5 1.5 0 0 1 2.9.2v1a1.5 1.5 0 0 1 2.9.4v4.6c0 3.4-2.6 6.4-6.4 6.4h-1.4c-2 0-3.6-.9-4.8-2.6l-3.4-4.9a1.6 1.6 0 0 1 2.4-2.1z',
  lines: 'M11.1 10.4v2.4M14.2 11v2M17.1 12.2v1.6',
  tip: [9.5, 2.4],
};

const ICON_SET = {
  // Home tiles and pills
  map: '<path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z"/><path class="l" d="M9 4v13.5M15 6.5V20"/><path class="a" d="M17.6 9.2l.7 1.5 1.6.2-1.2 1.1.3 1.6-1.4-.8-1.4.8.3-1.6-1.2-1.1 1.6-.2z"/>',
  // A reward chip also shows .cfx: coloured mist drifting inside the glass, as in a veiled orb.
  ball: '<path d="M6.5 21h11l-1.6-3.6H8.1z"/><circle cx="12" cy="10.5" r="7"/>'
    + '<clipPath id="ballGlass@"><circle cx="12" cy="10.5" r="6.25"/></clipPath><g class="cfx mist" clip-path="url(#ballGlass@)">'
    + '<circle class="mp mp1" cx="9.6" cy="9.4" r="3.6"/><circle class="mp mp2" cx="14.4" cy="9.8" r="3.4"/><circle class="mp mp3" cx="11.6" cy="13.4" r="3.5"/>'
    + '<circle class="mw" cx="12.4" cy="8.6" r="2.4"/></g>'
    + '<path class="l" style="stroke-width:1" d="M8.6 8.2a4 4 0 0 1 3-2.4"/><path class="f" d="' + star4(13.8, 12, 2.6) + '"/>',
  card: '<rect x="5.5" y="2.5" width="13" height="19" rx="2"/><rect class="l" style="stroke-width:.8" x="7.4" y="4.4" width="9.2" height="15.2" rx="1"/><path class="a" d="M12 7l1.3 3.4 3.4 1.3-3.4 1.3L12 16.4l-1.3-3.4-3.4-1.3 3.4-1.3z"/>',
  potion: '<path d="M9.5 2.8h5M10 3v5.2L4.8 17.4A2.6 2.6 0 0 0 7.1 21h9.8a2.6 2.6 0 0 0 2.3-3.6L14 8.2V3z"/><path class="a" d="M6.6 15h10.8l1.1 2.1a1.6 1.6 0 0 1-1.5 2.3H7a1.6 1.6 0 0 1-1.5-2.3z"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.9 0-1.4-1.3-1.6-1.3-3 0-1.1.9-1.9 2.3-1.9h2.6A3.4 3.4 0 0 0 21 10.8C21 6.4 17 3 12 3z"/><circle class="a" cx="7.5" cy="11" r="1.4"/><circle class="f" cx="10" cy="7" r="1.4"/><circle class="a" cx="14.6" cy="7" r="1.4"/>',
  gear: '<path d="M10.3 2.5h3.4l.5 2.4 1.9.8 2-1.4 2.4 2.4-1.4 2 .8 1.9 2.4.5v3.4l-2.4.5-.8 1.9 1.4 2-2.4 2.4-2-1.4-1.9.8-.5 2.4h-3.4l-.5-2.4-1.9-.8-2 1.4-2.4-2.4 1.4-2-.8-1.9-2.4-.5v-3.4l2.4-.5.8-1.9-1.4-2 2.4-2.4 2 1.4 1.9-.8z"/><circle class="a" cx="12" cy="12" r="3.2"/>',
  // Life: a seal-red heart with curved engraving and a star above it.
  heart: '<path class="a" d="M12 20.5S3.5 15.2 3.5 9.2A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 8.5 2.6c0 6-8.5 11.3-8.5 11.3z"/><path class="k" d="M18.6 10.4c-.2 2.2-1.6 4.4-3.8 6.4M16.6 11.6c-.3 1.6-1.3 3.2-2.9 4.7M14.5 12.9c-.3 1.1-.9 2.1-1.9 3.1"/><path class="f star" d="' + star4(12, 3.4, 2.1, 0.6) + '"/>',
  // Stardust: a compass star with rays and a seal at its heart.
  dust: '<path class="l" style="stroke-width:1.2" d="M5.6 5.6l2 2M18.4 5.6l-2 2M5.6 18.4l2-2M18.4 18.4l-2-2"/><path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z"/><path class="l" style="stroke-width:.6" d="M12 5.2v3.6M12 15.2v3.6M5.2 12h3.6M15.2 12h3.6"/><circle class="a" style="stroke:var(--ic-ink);stroke-width:.6" cx="12" cy="12" r="1.7"/>',
  // The Star Race: a pennant with a star on it.
  flag: '<path class="l" d="M5.5 21.5V3"/><path d="M5.5 4.2c3.2-1.7 5.6 1.5 8.6 0s4.4-1 5.4-.4v8.8c-1-.6-2.6-1-5.4.4s-5.4-1.7-8.6 0z"/><path class="f" d="' + star4(12.6, 8.6, 2.6) + '"/>',
  // Last week's winners.
  crown: '<path d="M3.6 8.4l4.3 3.8L12 5.4l4.1 6.8 4.3-3.8-1.7 10H5.3z"/><path class="l" d="M5.3 21h13.4"/><circle class="a" cx="12" cy="14.6" r="1.7"/><circle class="f" cx="3.6" cy="8.4" r="1.3"/><circle class="f" cx="12" cy="5.4" r="1.3"/><circle class="f" cx="20.4" cy="8.4" r="1.3"/>',
  // A group of friends.
  people: '<circle cx="15.6" cy="7.6" r="3"/><path d="M10.2 20.5c0-3.6 2.4-6 5.4-6s5.4 2.4 5.4 6z"/><circle class="a" cx="8.4" cy="9.4" r="3"/><path class="a" d="M3 20.5c0-3.4 2.4-5.6 5.4-5.6s5.4 2.2 5.4 5.6z"/>',
  // An invite link.
  link: '<path class="l" d="M10.2 13.8a4 4 0 0 0 5.6 0l3.3-3.3a4 4 0 0 0-5.6-5.6l-1.6 1.6"/><path class="l" d="M13.8 10.2a4 4 0 0 0-5.6 0l-3.3 3.3a4 4 0 0 0 5.6 5.6l1.6-1.6"/>',
  // The Moon Bomb: an eclipse, as it looks in the launcher.
  bomb: '<path class="f" style="stroke:var(--ic-ink);stroke-width:.6" d="' + corona() + '"/><circle class="j" style="stroke:var(--ic-line);stroke-width:.8" cx="12" cy="12" r="7"/><circle class="l" style="stroke:var(--ic-acc);stroke-width:1.1" cx="12" cy="12" r="5.9"/><path style="fill:#fff;stroke:none" d="' + star4(7.4, 7.4, 2.8, 0.6) + '"/>',
  // A reward chip also shows .cfx: a red glow round the head and sparks shed off
  // the trails (see .power-chip in css/style.css); hidden everywhere else.
  comet: '<circle class="cfx halo" cx="15.5" cy="15.5" r="5.6"/><path class="l tl" style="stroke-width:1.6" d="M11.6 11.6L3 3"/><path class="l ts ts1" style="stroke-width:1" d="M14 10.2L8.2 4.4"/><path class="l ts ts2" style="stroke-width:1" d="M10.2 14L4.4 8.2"/><circle class="cfx em em1" cx="4" cy="4" r="0.7"/><circle class="cfx em em2" cx="8.6" cy="4.8" r="0.55"/><circle class="cfx em em3" cx="4.8" cy="8.6" r="0.55"/><circle class="cfx em em4" cx="6.4" cy="6.4" r="0.5"/><circle class="cfx em em5" cx="2.8" cy="4" r="0.45"/><circle class="a" cx="15.5" cy="15.5" r="4.6"/><path class="k" d="M19 14.2a3.7 3.7 0 0 1-4.8 4.8M17.7 15.4a2.3 2.3 0 0 1-2.3 2.3"/>',
  moon: '<circle cx="12" cy="12" r="8.5"/><circle class="l" style="stroke-width:1" cx="9" cy="10" r="1.8"/><circle class="l" style="stroke-width:1" cx="14.6" cy="14.6" r="2.4"/><circle class="l" style="stroke-width:1" cx="14.2" cy="7.8" r="1.1"/><path class="k" d="M18.4 13.4a6.8 6.8 0 0 1-5 5"/>',
  // The Prism Orb: a foil prism in a ring of every colour, as it looks in the launcher.
  prism: '<circle cx="12" cy="12" r="9.6"/><path class="l rb" style="stroke:#ff4f6d;stroke-width:2.2" d="M12.57 3.92A8.1 8.1 0 0 1 18.72 7.47"/><path class="l rb" style="stroke:#ffb627;stroke-width:2.2" d="M19.28 8.45A8.1 8.1 0 0 1 19.28 15.55"/><path class="l rb" style="stroke:#ffe066;stroke-width:2.2" d="M18.72 16.53A8.1 8.1 0 0 1 12.57 20.08"/><path class="l rb" style="stroke:#3fe0a0;stroke-width:2.2" d="M11.43 20.08A8.1 8.1 0 0 1 5.28 16.53"/><path class="l rb" style="stroke:#58b8ff;stroke-width:2.2" d="M4.72 15.55A8.1 8.1 0 0 1 4.72 8.45"/><path class="l rb" style="stroke:#9a63ff;stroke-width:2.2" d="M5.28 7.47A8.1 8.1 0 0 1 11.43 3.92"/><path class="f" style="stroke:var(--ic-ink);stroke-width:.7" d="M12 6.6l4.9 8.6H7.1z"/><path class="a" style="stroke:none" d="M12 6.9l4.6 8.1H12z"/>',
  gift: '<rect x="3.5" y="9" width="17" height="11.5" rx="1.5"/><rect x="2.5" y="6" width="19" height="4" rx="1.2"/><path class="a" d="M10.4 6h3.2v14.5h-3.2z"/><path class="l" d="M12 6c-1-3-5.5-4-5.5-1.4C6.5 6 9 6 12 6c3 0 5.5 0 5.5-1.4C17.5 2 13 3 12 6z"/>',
  // The Astral Chest, as the Arcana Coffer: a domed lid with a band of
  // stars, the black panel with the eye in a sun as its lock, ball feet.
  chest: '<circle class="f" cx="6.2" cy="20.6" r="1.3"/><circle class="f" cx="17.8" cy="20.6" r="1.3"/>'
    + '<path d="M3.4 11.6V9.8c0-3 3.9-5.3 8.6-5.3s8.6 2.3 8.6 5.3v1.8z"/>'
    + '<path class="l" style="stroke-width:.8" d="M3.6 9.2h16.8"/>'
    + '<path class="f" d="' + star4(7.6, 7.4, 1.25, 0.32) + star4(16.4, 7.4, 1.25, 0.32) + star4(12, 6.2, 1, 0.26) + '"/>'
    + '<rect x="3.4" y="11.6" width="17.2" height="8.4" rx="1"/>'
    + '<rect class="j" x="6.1" y="13.1" width="11.8" height="5.4" rx=".6"/>'
    + '<path class="l" style="stroke-width:.6" d="' + spokesAt(8, 2.4, 3.4, 12, 15.8, 22.5) + '"/>'
    + '<path class="f" d="M9.5 15.8c.8-1.1 1.6-1.6 2.5-1.6s1.7.5 2.5 1.6c-.8 1.1-1.6 1.6-2.5 1.6s-1.7-.5-2.5-1.6z"/>'
    + '<circle class="a" style="stroke:none" cx="12" cy="15.8" r=".9"/>',
  book: '<path d="M4 4.5h6.5A2.5 2.5 0 0 1 12 6v14a2.2 2.2 0 0 0-2-1.3H4zM20 4.5h-6.5A2.5 2.5 0 0 0 12 6v14a2.2 2.2 0 0 1 2-1.3h6z"/><path class="f" d="' + star4(16.4, 11, 2.4) + '"/>',
  paw: '<ellipse class="a" cx="12" cy="16" rx="4.6" ry="3.8"/><circle cx="6" cy="10.5" r="1.9"/><circle cx="9.6" cy="6.8" r="1.9"/><circle cx="14.4" cy="6.8" r="1.9"/><circle cx="18" cy="10.5" r="1.9"/>',
  trophy: '<path d="M7 3.5h10v5a5 5 0 0 1-10 0z"/><path class="l" d="M7 5.5H4v1.5a3 3 0 0 0 3 3M17 5.5h3v1.5a3 3 0 0 1-3 3M12 13.5v4"/><path d="M8 20.5h8l-1-3H9z"/><path class="f" d="' + star4(12, 8, 2.4) + '"/>',
  flame: '<path d="M12 21.5c-4 0-6.5-2.7-6.5-6.2 0-4.3 4-6.3 4.6-11.3 3.6 2.4 4.1 5 3.9 7 1-.6 1.8-1.7 2-3 1.6 1.8 2.5 4.2 2.5 6.6 0 4-2.6 6.9-6.5 6.9z"/><path class="a" d="M12 21.5c-1.8 0-2.9-1.2-2.9-2.8 0-2 1.8-2.7 2.4-5 1.8 1.4 3.4 2.8 3.4 4.9 0 1.7-1.2 2.9-2.9 2.9z"/>',
  // The Lucky Streak's flame (flamesEl in js/ui.js): the flame's outline in
  // three layers of fire, a bright gold heart in a red one, each licking up at
  // its own speed. Its .cfx embers rise off the tips once the streak is full.
  streak: '<path d="M12 21.5C8 21.5 5.5 18.8 5.5 15.3C5.5 11 9.5 9 10.1 4C13.7 6.4 14.2 9 14 11C15 10.4 15.8 9.3 16 8C17.6 9.8 18.5 12.2 18.5 14.6C18.5 18.6 15.9 21.5 12 21.5Z"/>'
    + '<path class="a mid" style="stroke-width:1" d="M12 21.5C9.4 21.5 7.6 19.6 7.6 17.2C7.6 14.2 10.4 12.6 10.9 9C13.4 10.8 13.9 12.8 13.7 14.3C14.4 13.9 15 13.1 15.2 12.2C16.2 13.4 16.6 14.9 16.6 16.6C16.6 19.4 14.8 21.5 12 21.5Z"/>'
    + '<path class="hot" d="M12 21.5C10.7 21.5 9.9 20.6 9.9 19.5C9.9 18.1 11.2 17.4 11.7 15.6C13 16.6 14.1 17.8 14.1 19.4C14.1 20.6 13.2 21.5 12 21.5Z"/>'
    + [[10.4, 4.6, 0.6, 0, 1.3, -1], [15.8, 8.4, 0.5, -0.45, 1.1, 1.4], [12.6, 6.6, 0.55, -0.8, 1.5, 0.4], [9, 7.4, 0.45, -0.25, 1.2, -1.6], [14.6, 5.6, 0.45, -1, 1.4, 1]]
      .map(([x, y, r, e, u, dx]) => `<circle class="cfx em" cx="${x}" cy="${y}" r="${r}" style="--e:${e}s;--u:${u}s;--dx:${dx}px"/>`).join(''),
  star: '<path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z"/>',
  great: '<path class="a" d="M11 3.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L11 18.2l-5.6 3 1.1-6.3-4.6-4.4 6.3-.9z"/><path class="f" d="' + star4(19.6, 4.4, 3.4, 0.7) + '"/>',
  bubbles: '<circle cx="9" cy="14" r="6"/><circle cx="17.5" cy="7.5" r="3.5"/><path class="l" style="stroke-width:1" d="M6 12a3 3 0 0 1 2-2"/><circle class="a" cx="18.6" cy="17.2" r="2"/>',
  shoot: '<path class="l" d="M2.5 13.5l9-6M4 18l9-6.5"/><path class="a" d="M17 4.5l1.4 2.9 3.1.5-2.3 2.2.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.2 3.1-.5z"/>',
  crescent: '<path d="M15.5 3.2A8.8 8.8 0 1 0 20.8 15 7 7 0 0 1 15.5 3.2z"/><path class="f" d="' + star4(17.4, 8.6, 2.2) + '"/>',
  dice: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><circle class="a" cx="8.3" cy="8.3" r="1.5"/><circle class="a" cx="12" cy="12" r="1.5"/><circle class="a" cx="15.7" cy="15.7" r="1.5"/>',
  sunrise: '<path class="a" d="M5 17a7 7 0 0 1 14 0z"/><path class="l" d="M2.5 20.5h19M12 3.5v3M4.8 7.8l2.1 2.1M19.2 7.8l-2.1 2.1"/>',
  candle: '<rect x="8" y="10" width="8" height="11" rx="1.2"/><path class="l" style="stroke-width:1" d="M12 10V8.4"/><path class="f" d="M12 2.6c1.8 2 2.6 3.4 2.6 4.4a2.6 2.6 0 0 1-5.2 0c0-1 .8-2.4 2.6-4.4z"/><path class="k" d="M14.4 12.5v6"/>',
  spark: '<path class="c" d="' + star4(12, 12, 10, 2.4) + '"/>',
  hand: `<path d="${HAND.body}"/><path class="l" style="stroke-width:1" d="${HAND.lines}"/>`,
  // Share anonymous play data.
  chart: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path class="a" d="M7 17.2v-4.4h2.6v4.4zM10.7 17.2V7.6h2.6v9.6zM14.4 17.2v-6.4H17v6.4z"/>',
  // The Wicked difficulty.
  skull: '<path d="M12 3C7.4 3 4 6.2 4 10.4c0 2.6 1.3 4.6 3.2 5.7V19a1.5 1.5 0 0 0 1.5 1.5h6.6a1.5 1.5 0 0 0 1.5-1.5v-2.9c1.9-1.1 3.2-3.1 3.2-5.7C20 6.2 16.6 3 12 3z"/><circle class="a" cx="8.9" cy="11" r="2.1"/><circle class="a" cx="15.1" cy="11" r="2.1"/><path class="j" d="M12 13.6l-1.1 2h2.2z"/><path class="l" style="stroke-width:1" d="M10.2 17.6v2.9M13.8 17.6v2.9"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle class="l" cx="12" cy="12" r="5.6"/><circle class="a" cx="12" cy="12" r="2.4"/>',
  home: '<path d="M5.5 10v10.5h13V10L12 4.3z"/><path class="l" d="M3 11.5l9-7.8 9 7.8"/><path class="a" d="M10 20.5v-5.5h4v5.5z"/>',
  sound: '<path d="M3.5 9h4l5-4.5v15l-5-4.5h-4z"/><path class="l" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  music: '<path class="l" d="M9 17.5V5.2l10-2.2v12.5"/><path class="l" style="stroke-width:2.2" d="M9 7.6l10-2.2"/><ellipse class="a" cx="6.8" cy="17.8" rx="2.8" ry="2.2"/><ellipse class="a" cx="16.8" cy="15.3" rx="2.8" ry="2.2"/>',
  phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2"/><rect class="j" x="8.6" y="5" width="6.8" height="10.4" rx=".6"/><path class="l" d="M10.6 18.4h2.8M3 8.5l1.5 1.5L3 11.5l1.5 1.5L3 14.5M21 8.5L19.5 10l1.5 1.5-1.5 1.5 1.5 1.5"/><path class="f" d="' + star4(12, 10.2, 2.4) + '"/>',
  snow: '<path class="l" d="' + snowflake() + '"/><circle class="a" cx="12" cy="12" r="2"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10.5" rx="1.5"/><path class="l" d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><circle class="a" cx="12" cy="15.5" r="1.8"/>',
  // The Wheel of the Year: eight spokes, one for each sabbat.
  wheel: '<circle cx="12" cy="12" r="9.5"/><circle class="l" style="stroke-width:1" cx="12" cy="12" r="6.4"/><path class="l" style="stroke-width:1.2" d="' + spokes(8, 2.3, 9.5) + '"/><circle class="a" cx="12" cy="12" r="2.3"/>',
  hourglass: '<path d="M7 3c0 5 5 6.4 5 9s-5 4-5 9h10c0-5-5-6.4-5-9s5-4 5-9z"/><path class="a" d="M8.6 20.2c.5-2.6 2.6-3.6 3.4-4.8.8 1.2 2.9 2.2 3.4 4.8zM9.6 6.6h4.8L12 9.6z"/><path class="l" style="stroke-width:1.8" d="M5.5 2.8h13M5.5 21.2h13"/>',
  // The special orbs, as they look in the sky (js/render.js).
  // Crystal orb: the orb in a cut hexagon, in a frosted hexagon frame.
  shell: '<path d="' + hexagon(10.8) + '"/>'
    + '<path class="l" style="stroke-width:.7" d="' + spokes(6, 7.2, 10.8) + '"/>'
    + '<path class="l" style="stroke-width:1" d="' + hexagon(7.2) + '"/>'
    + '<circle class="a" cx="12" cy="12" r="4.3"/>'
    + '<path class="l" style="stroke-width:.8" d="M9.7 10.9a2.6 2.6 0 0 1 1.6-1.7"/>',
  // Thorns: a bramble wreath round the orb, thorns out, a rosebud on it.
  wreath: '<circle class="a" cx="12" cy="12" r="5.6"/>'
    + '<path class="f" style="stroke:var(--ic-ink);stroke-width:.4" d="' + thornsAround(9, 8.6, 11.7, 10) + '"/>'
    + '<circle class="l" style="stroke-width:2.8" cx="12" cy="12" r="8.4"/>'
    + '<circle class="l" style="stroke:var(--ic-ink);stroke-width:.7;stroke-dasharray:1.7 1.5" cx="12" cy="12" r="8.4"/>'
    + '<circle class="a" cx="18.2" cy="6" r="2"/><path class="k" d="M17.4 5.4a1 1 0 0 1 1.4 1"/>',
  // Veiled orb: smoke glass with a colour drifting in it, and a twinkle.
  veil: '<circle class="j" style="stroke:var(--ic-line)" cx="12" cy="12" r="9"/>'
    + '<g style="opacity:.9"><circle class="a" style="stroke:none" cx="10.2" cy="12.8" r="3.7"/><circle class="a" style="stroke:none" cx="14.3" cy="11.2" r="3.1"/><circle class="a" style="stroke:none" cx="13.2" cy="15" r="2.7"/></g>'
    + '<circle style="fill:#fff;stroke:none;opacity:.22" cx="11.4" cy="11.2" r="2.2"/>'
    + '<path class="l" style="stroke-width:.8" d="M7.4 8a5.6 5.6 0 0 1 3.1-2.3"/>'
    + '<path class="f" d="' + star4(16.2, 6.8, 1.6, 0.36) + '"/>',
  // Shifting orb: the orb, and the next colour waiting in its bubble.
  shift: '<circle cx="13.8" cy="10.2" r="7.6"/>'
    + '<circle class="l" style="stroke-width:.9" cx="13.8" cy="10.2" r="3.9"/><circle class="f" cx="13.8" cy="10.2" r="1.3"/>'
    + '<circle class="a" cx="6.3" cy="17.7" r="4.1"/>'
    + '<path class="l" style="stroke-width:.8" d="M4.4 16.6a2.3 2.3 0 0 1 1.5-1.3"/>'
    + '<path class="f" style="stroke:var(--ic-ink);stroke-width:.4" d="M9.3 12.6l3.2-.9-.9 3.2z"/>',
  // Hex orb: an eye with lashes above and below, watching.
  hex: '<path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/>'
    + '<circle class="a" cx="12" cy="12" r="3.8"/><circle class="j" cx="12" cy="12" r="1.6"/>'
    + '<path class="l" style="stroke-width:1.1" d="M4.7 8.8L3.2 6.8M7.8 6.5L7 4.2M12 5.5V3M16.2 6.5l.8-2.3M19.3 8.8l1.5-2"/>'
    + '<path class="l" style="stroke-width:.9" d="M6.3 16.4l-1 1.4M9.9 18.1l-.4 1.7M14.1 18.1l.4 1.7M17.7 16.4l1 1.4"/>',
  // Cauldron: the iron pot on its feet, brew in its mouth, three pips.
  cauldron: '<path class="f" d="M6.6 18.6l-1 3h2.6l.6-2.2zM17.4 18.6l1 3h-2.6l-.6-2.2z"/>'
    + '<path class="l" style="stroke-width:1.1" d="M4.4 9.6c-2 .1-2.4 2.7-.5 3M19.6 9.6c2 .1 2.4 2.7.5 3"/>'
    + '<path d="M4 9.2h16c.6 1.2 1 2.6 1 4 0 4.4-4 7.6-9 7.6s-9-3.2-9-7.6c0-1.4.4-2.8 1-4z"/>'
    + '<ellipse cx="12" cy="8.8" rx="9" ry="2.6"/><ellipse class="a" style="stroke:none" cx="12" cy="8.9" rx="7" ry="1.5"/>'
    + '<circle class="l" style="stroke-width:.9" cx="8.2" cy="14.6" r="1.3"/><circle class="l" style="stroke-width:.9" cx="12" cy="15.3" r="1.3"/><circle class="l" style="stroke-width:.9" cx="15.8" cy="14.6" r="1.3"/>',
  // Lunar mirror: the moon's glass in a beaded foil frame.
  lunar: '<circle class="f" style="stroke:var(--ic-ink);stroke-width:.5" cx="12" cy="12" r="10.4"/>'
    + dotsAround(12, 8.8, 0.6, 'j', 15)
    + '<circle style="fill:#cdc6ea;stroke:var(--ic-ink);stroke-width:.6" cx="12" cy="12" r="7"/>'
    + '<path class="j" d="M5.1 13.3a7 7 0 0 0 13.8 0c-2.2-1.1-4.5-1.6-6.9-1.6s-4.7.5-6.9 1.6z"/>'
    + '<path style="fill:#fff;stroke:none" d="' + star4(9.2, 8.7, 1.4, 0.32) + '"/>'
    + '<path style="fill:none;stroke:#fff;stroke-width:.9;opacity:.8" d="M13.4 6.6l3 3"/>',
  // Nightshade: a lacquered seal with its foil sprig, berries and a ring of dots.
  shade: '<circle cx="12" cy="12" r="10"/>'
    + dotsAround(16, 8.6, 0.48)
    + '<path class="l" style="stroke-width:1.1" d="M11.2 18.6c.5-3.2 1.6-5.6 1.2-9.2"/>'
    + '<path class="f" d="M11.7 15.2c-2-.1-3.5-1.2-4-3 2 0 3.5 1.1 4 3zM12.4 13.4c1.5-1.1 3.3-1.3 4.6-.6-1.1 1.3-2.9 1.5-4.6.6z"/>'
    + '<circle class="a" cx="10.3" cy="7.6" r="1.5"/><circle class="a" cx="14.2" cy="7.2" r="1.5"/><circle class="a" cx="12.3" cy="9.3" r="1.5"/>',
  // Tombstone: a standing runestone with its carved mark, grass at its foot.
  runestone: '<path d="M6.7 21.2L6.1 10.6 7.9 5.6 11 3.6h2.6l3.3 2.2 1.1 4.5-.6 10.9z"/>'
    + '<path class="a" d="' + star4(12, 12.4, 3.6, 0.8) + '"/>'
    + '<path class="k" d="M8.2 7.2l1.3-1.6M15.6 15.6l.6 2.4"/>'
    + '<path class="l" d="M4 21.2h16"/>',
  eye: '<path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle class="a" cx="12" cy="12" r="3.8"/><circle class="j" cx="12" cy="12" r="1.6"/>',
  bat: '<path d="M12 8.2l.9-1.4.5 1.8c1.8-.2 4.6-1.6 6.6-3.6.4 2.6 1.3 4.8 2.5 6.2-1.4-.5-2.9-.3-3.8.5-.6-.9-1.8-1.4-2.9-1.1.1 1.7-1.1 3.6-3.8 5-2.7-1.4-3.9-3.3-3.8-5-1.1-.3-2.3.2-2.9 1.1-.9-.8-2.4-1-3.8-.5 1.2-1.4 2.1-3.6 2.5-6.2 2 2 4.8 3.4 6.6 3.6l.5-1.8z"/><circle class="a" cx="11.1" cy="9.8" r=".7"/><circle class="a" cx="12.9" cy="9.8" r=".7"/>',
  orbit: '<g transform="rotate(-20 12 12)"><path class="l" style="stroke-width:1" d="M1.5 12a10.5 3.4 0 0 1 21 0"/></g><circle cx="12" cy="12" r="6.4"/><g transform="rotate(-20 12 12)"><path class="l" style="stroke-width:1.4" d="M1.5 12a10.5 3.4 0 0 0 21 0"/><circle class="f" cx="17.6" cy="14.9" r="1.9"/></g>',
  eclipse: '<path class="l" style="stroke-width:1.2" d="' + spokes(8, 9.4, 11.6) + '"/><circle class="j" style="stroke:var(--ic-line);stroke-width:1.5" cx="12" cy="12" r="7.4"/><path class="f" d="M5.6 9.2a7.4 7.4 0 0 1 4.4-4.3 6.6 6.6 0 0 0-4.4 4.3z"/>',
  stars: '<path d="' + star4(9.5, 13, 8, 1.8) + '"/><path class="a" d="' + star4(18.5, 5.5, 3.6, 0.9) + '"/><path class="f" d="' + star4(18.8, 17.6, 2.4, 0.6) + '"/>',
  tower: '<path d="M9.4 21.5L11 8h2l1.6 13.5z"/><path class="l" d="M6.5 21.5h11M10.2 14.6h3.6M12 8V5.6"/><path class="a" d="' + star4(12, 3.6, 2.4, 0.7) + '"/>',
  broom: '<path class="l" style="stroke-width:1.8" d="M19.5 3L11.8 12"/><path d="M12.8 11.2l-4.8 3.4c-1.6 1.3-2.8 3.3-3.4 6.2 2.9-.6 4.9-1.8 6.2-3.4l3.4-4.8z"/><path class="a" d="M11.4 10.4l3.4 3.4-1.2 1.2-3.4-3.4z"/><path class="k" d="M8.6 16.2l-2.3 2.3M10.4 17.1l-2.2 2.2"/>',
  // Festival collectibles and sabbats
  egg: '<path d="M12 2.5c3.9 0 7 5.6 7 10.6a7 7 0 0 1-14 0C5 8.1 8.1 2.5 12 2.5z"/><path class="a" style="stroke-width:1" d="M5.3 11.6l2.2-1.8 2.2 1.8 2.3-1.8 2.2 1.8 2.2-1.8 2.3 1.8.4 2.4-2.7-1.6-2.2 1.8-2.2-1.8-2.3 1.8-2.2-1.8-2.6 1.6z"/><circle class="f" cx="9" cy="17" r=".9"/><circle class="f" cx="12" cy="17.8" r=".9"/><circle class="f" cx="15" cy="17" r=".9"/>',
  sunflower: '<path d="' + burst(12, 6.4, 10.2) + '"/><circle class="a" cx="12" cy="12" r="4.6"/><path class="k" d="M9.6 10.6l4.8 2.8M9.6 13.4l4.8-2.8M12 9.2v5.6"/>',
  wheat: '<path class="l" d="M12 21.5V6"/>'
    + [[12, 4.6, 0], [9.6, 8.4, -35], [14.4, 8.4, 35], [9.6, 12.2, -35], [14.4, 12.2, 35], [9.6, 16, -35], [14.4, 16, 35]]
      .map(([x, y, a]) => `<ellipse cx="${x}" cy="${y}" rx="1.7" ry="3" transform="rotate(${a} ${x} ${y})"/>`).join(''),
  apple: '<path class="a" d="M12 7.5c-1.8-1.2-4.2-1.6-6 0-2.6 2.3-2 7.6.6 10.6 1.5 1.8 3.2 2.6 5.4 1.6 2.2 1 3.9.2 5.4-1.6 2.6-3 3.2-8.3.6-10.6-1.8-1.6-4.2-1.2-6 0z"/><path class="l" d="M12 7.5c0-2 .8-3.6 2.2-4.6"/><path d="M12.8 5.6c1.5-1.8 4-2.2 5.4-1.4-1 1.6-3.2 2.4-5.4 1.4z"/><path class="k" d="M17.6 11a5.6 5.6 0 0 1-2.2 6"/>',
  pumpkin: '<path d="M12 6.8c-2.4-1.5-9-1-9 6.2 0 4.7 3.3 7.5 9 7.5s9-2.8 9-7.5c0-7.2-6.6-7.7-9-6.2z"/><path class="l" d="M12 6.8c0-1.6.6-2.8 1.8-3.6"/><path class="f" d="M7.4 12.4l1.6-2.4 1.6 2.4zM13.4 12.4l1.6-2.4 1.6 2.4zM6.8 14.6l1.7 1.3 1.7-1 1.8 1 1.8-1 1.7 1 1.7-1.3c-.7 2.4-2.6 3.6-5.2 3.6s-4.5-1.2-5.2-3.6z"/>',
  sun: '<path class="l" style="stroke-width:1.3" d="' + spokes(8, 7.2, 10.4, 22.5) + spokes(4, 7.2, 11, 0) + '"/><circle cx="12" cy="12" r="5"/><circle class="f" cx="12" cy="12" r="2.6"/>',
  blossom: '<path d="' + blossom(3.4, 3.3) + '"/><circle class="a" cx="12" cy="12" r="2.1"/>',
  soulcake: '<circle cx="12" cy="12" r="8.8"/><circle class="l" style="stroke-width:.8" cx="12" cy="12" r="6.8"/><path class="a" style="stroke-width:1" d="M10.8 5.6h2.4v5.2h5.2v2.4h-5.2v5.2h-2.4v-5.2H5.6v-2.4h5.2z"/>',
};

// The emoji the interface writes, and the icon each one becomes.
const ICON_EMOJI = {
  '🗺️': 'map', '🗺': 'map', '🔮': 'ball', '🃏': 'card', '🧪': 'potion', '🎨': 'palette', '⚙️': 'gear', '⚙': 'gear',
  '💜': 'heart', '🖤': 'heart off', '✨': 'dust', '☄️': 'comet', '🌕': 'moon', '🌈': 'prism', '🎁': 'gift',
  '📖': 'book', '🐾': 'paw', '🏆': 'trophy', '🔥': 'flame', '⭐': 'star', '🌟': 'great', '🫧': 'bubbles',
  '🌠': 'shoot', '🌙': 'crescent', '🎲': 'dice', '🌅': 'sunrise', '🕯️': 'candle', '🕯': 'candle', '✦': 'spark',
  '🎯': 'target', '🏠': 'home', '🔊': 'sound', '🎵': 'music', '📳': 'phone', '📲': 'phone', '❄️': 'snow',
  '🔒': 'lock', '☸️': 'wheel', '⏳': 'hourglass', '💎': 'shell', '🌿': 'wreath', '🌫️': 'veil', '🌫': 'veil',
  '🧿': 'hex', '🪞': 'lunar', '🍄': 'shade', '🦇': 'bat', '🪐': 'orbit', '🌑': 'eclipse', '🌌': 'stars', '🗼': 'tower',
  '🧹': 'broom', '🥚': 'egg', '🌻': 'sunflower', '🌾': 'wheat', '🍎': 'apple', '🎃': 'pumpkin', '☀️': 'sun',
  '🌸': 'blossom', '🍪': 'soulcake', '💣': 'bomb',
  '🏁': 'flag', '👑': 'crown', '👥': 'people', '🔗': 'link',
  '👆': 'hand', '📊': 'chart', '☠️': 'skull', '☠': 'skull', '👁️': 'eye', '👁': 'eye',
};
// An emoji, or a familiar's mark (Icons.mark).
const ICON_RE = new RegExp(`(${Object.keys(ICON_EMOJI).sort((a, b) => b.length - a.length).map(k => k.replace(/[*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\uFE0F?|\uE000([a-z]+)\uE001`, 'u');
// For the canvas (Icons.paint): each icon's shapes, and each deck's colours.
const ICON_SHAPES = new Map();
const ICON_COLORS = new WeakMap();
const escHtml = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const Icons = {
  SET: ICON_SET,
  EMOJI: ICON_EMOJI,
  HAND,
  uid: 0,

  // A familiar, written into a line of text: 'Free 5 owls ' + Icons.mark('owl').
  mark: name => `\uE000${name}\uE001`,

  // name may carry a modifier: 'heart off' is the heart, emptied.
  svg(name) {
    const [base, ...mods] = name.split(' ');
    if (typeof Familiars !== 'undefined' && Familiars.ART[base]) return `<svg class="ic ic-fam ic-${base}" viewBox="0 0 24 24" aria-hidden="true">${Familiars.svg(base)}</svg>`;
    // '@' in an icon's art stands for an id of its own (a clip path), unique on the page.
    const art = ICON_SET[base].includes('@') ? ICON_SET[base].replaceAll('@', `-${++Icons.uid}`) : ICON_SET[base];
    return `<svg class="${['ic', `ic-${base}`, ...mods].join(' ')}" viewBox="0 0 24 24" aria-hidden="true">${art}</svg>`;
  },

  // A string as text pieces and icon names: 'Win ✨' -> ['Win ', { icon: 'dust' }].
  split(text) {
    const out = [];
    let rest = String(text);
    for (let m = ICON_RE.exec(rest); m; m = ICON_RE.exec(rest)) {
      if (m.index) out.push(rest.slice(0, m.index));
      out.push({ icon: m[2] || ICON_EMOJI[m[1]] });
      rest = rest.slice(m.index + m[0].length);
    }
    if (rest) out.push(rest);
    return out;
  },

  has: text => ICON_RE.test(String(text)),

  // Markup for a string, its emoji drawn as icons (for U.el's `html`).
  html(text) {
    return this.split(text).map(p => (typeof p === 'string' ? escHtml(p) : this.svg(p.icon))).join('');
  },

  node(name) {
    const t = document.createElement('template');
    t.innerHTML = this.svg(name);
    return t.content.firstChild;
  },

  // DOM nodes for a string, its emoji drawn as icons.
  nodes(text) {
    return this.split(text).map(p => (typeof p === 'string' ? document.createTextNode(p) : this.node(p.icon)));
  },

  // Set an element's text, drawing its emoji.
  setText(node, text) {
    if (Icons.has(text)) node.replaceChildren(...Icons.nodes(text));
    else node.textContent = text;
  },

  // ---- On a canvas: the board and the lessons ----
  // The same icons drawn with a canvas, coloured as .ic in css/style.css
  // colours them, from a deck's colours (Icons.colors). Each icon's art is
  // read once into shapes.
  colors(ui, off = false) {
    const key = off ? 'off' : 'on';
    const memo = (ICON_COLORS.get(ui) || ICON_COLORS.set(ui, {}).get(ui));
    if (memo[key]) return memo[key];
    const mix = (a, b, t) => {
      const [p, q] = [a, b].map(h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; });
      return `rgb(${p.map((v, i) => Math.round(v * (1 - t) + q[i] * t)).join(',')})`;
    };
    // Off (.ic.off; an unlit flame): the seal turns to card, the foil to its dim rule.
    const line = off ? mix(ui.foil, ui.card, 0.56) : ui.foil;
    memo[key] = { body: ui.card2, line, acc: off ? ui.card2 : ui.seal, ink: mix(ui.card, '#000000', 0.65), text: ui.text, hot: off ? ui.card2 : mix(line, '#ffffff', 0.5) };
    if (!off) memo[key].off = this.colors(ui, true);
    return memo[key];
  },

  // An icon's shapes, each { path, cls, at (a circle's centre), fill, stroke,
  // width, dash, opacity, fx, vars (its --custom properties) }.
  // fill and stroke name a colour in Icons.colors, or are a colour themselves.
  shapes(name) {
    if (ICON_SHAPES.has(name)) return ICON_SHAPES.get(name);
    const doc = new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${ICON_SET[name].replaceAll('@', '-c')}</svg>`, 'image/svg+xml');
    const list = [];
    const VAR = { 'var(--ic-body)': 'body', 'var(--ic-line)': 'line', 'var(--ic-acc)': 'acc', 'var(--ic-ink)': 'ink' };
    const walk = (node, m, fx, opacity) => {
      for (const el of node.children) {
        const tag = el.tagName;
        if (tag === 'clipPath' || tag === 'defs') continue;
        const cls = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
        const style = Object.fromEntries((el.getAttribute('style') || '').split(';').map(d => d.split(':').map(t => t.trim())).filter(d => d[0]));
        const tr = /rotate\(([-\d.]+) ([-\d.]+) ([-\d.]+)\)/.exec(el.getAttribute('transform') || '');
        const mm = tr ? m.translate(+tr[2], +tr[3]).rotate(+tr[1]).translate(-tr[2], -tr[3]) : m;
        const isFx = fx || cls.includes('cfx');
        const op = opacity * (style.opacity ? Number(style.opacity) : 1);
        if (tag === 'g') { walk(el, mm, isFx, op); continue; }
        const n = k => Number(el.getAttribute(k) || 0);
        const shape = new Path2D();
        if (tag === 'path') shape.addPath(new Path2D(el.getAttribute('d')));
        else if (tag === 'circle') shape.arc(n('cx'), n('cy'), n('r'), 0, Math.PI * 2);
        else if (tag === 'ellipse') shape.ellipse(n('cx'), n('cy'), n('rx'), n('ry'), 0, 0, Math.PI * 2);
        else if (tag === 'rect') shape.roundRect(n('x'), n('y'), n('width'), n('height'), n('rx'));
        else continue;
        const path = new Path2D();
        path.addPath(shape, mm);
        // The page's rules, in their order (later ones win), then the shape's own style.
        const s = { fill: 'body', stroke: 'line', width: 1.5 };
        const RULES = { l: { fill: 'none' }, a: { fill: 'acc' }, f: { fill: 'line', stroke: 'none' }, k: { fill: 'none', stroke: 'ink', width: 0.75 }, j: { fill: 'ink', stroke: 'none' }, c: { fill: 'current', stroke: 'none' }, hot: { fill: 'hot', stroke: 'none' } };
        for (const k of Object.keys(RULES)) if (cls.includes(k)) Object.assign(s, RULES[k]);
        if (style.fill) s.fill = VAR[style.fill] || style.fill;
        if (style.stroke) s.stroke = VAR[style.stroke] || style.stroke;
        if (style['stroke-width']) s.width = Number(style['stroke-width']);
        const at = tag === 'circle' ? [n('cx'), n('cy')] : null; // where an ember rises from
        const vars = Object.fromEntries(Object.entries(style).filter(([k]) => k.startsWith('--')).map(([k, v]) => [k.slice(2), parseFloat(v)]));
        list.push({ path, cls, at, ...s, dash: style['stroke-dasharray'] ? style['stroke-dasharray'].split(/\s+/).map(Number) : null, opacity: op, fx: isFx, vars });
      }
    };
    walk(doc.documentElement, new DOMMatrix(), false, 1);
    ICON_SHAPES.set(name, list);
    return list;
  },

  // Draw an icon size pixels square, centred on (x, y). colors: Icons.colors.
  // fx: the effects a reward chip shows (.cfx). move(shape, i): a shape's
  // motion just now, { sx, sy, skew (radians), ox, oy, dx, dy, alpha },
  // its scale and skew taken about (ox, oy), as CSS's transform-origin.
  paint(g, name, x, y, size, { colors, fx = false, alpha = 1, move = null } = {}) {
    const [base, ...mods] = name.split(' ');
    if (typeof Familiars !== 'undefined' && Familiars.ART[base]) {
      g.save(); g.globalAlpha *= alpha;
      Familiars.draw(g, base, x, y, size);
      g.restore();
      return;
    }
    const off = mods.includes('off');
    if (off && colors.off) colors = colors.off;
    const k = size / 24, current = g.fillStyle;
    g.save();
    g.translate(x - size / 2, y - size / 2);
    g.scale(k, k);
    g.lineJoin = 'round'; g.lineCap = 'round';
    this.shapes(base).forEach((s, i) => {
      if ((s.fx && !fx) || (off && s.cls.includes('star'))) return;
      const m = move && move(s, i);
      if (m && m.alpha <= 0) return;
      g.save();
      if (m) {
        g.translate((m.ox || 0) + (m.dx || 0), (m.oy || 0) + (m.dy || 0));
        g.transform(m.sx ?? 1, 0, (m.sx ?? 1) * Math.tan(m.skew || 0), m.sy ?? 1, 0, 0);
        g.translate(-(m.ox || 0), -(m.oy || 0));
      }
      g.globalAlpha *= alpha * s.opacity * (m?.alpha ?? 1);
      const c = v => (v === 'current' ? current : colors[v] || v);
      if (s.fill !== 'none') { g.fillStyle = c(s.fill); g.fill(s.path); }
      if (s.stroke !== 'none') {
        g.strokeStyle = off && s.cls.includes('rb') ? colors.line : c(s.stroke); g.lineWidth = s.width;
        if (s.dash) g.setLineDash(s.dash);
        g.stroke(s.path);
      }
      g.restore();
    });
    g.restore();
  },

  // Words on a canvas with their emoji drawn as icons ('+3 ✨'), placed as
  // fillText places them by the canvas's textAlign, with textBaseline
  // 'middle'. The icons stand 1.2 times the font size, as .ic does beside
  // text. stroke: outline the words first, with the canvas's strokeStyle;
  // fill: false outlines only the words (a drop shadow under them).
  text(g, str, x, y, size, { colors, stroke = false, fill = true } = {}) {
    const parts = this.split(str);
    if (!parts.some(p => typeof p !== 'string')) {
      if (stroke) g.strokeText(str, x, y);
      if (fill) g.fillText(str, x, y);
      return;
    }
    // The spark stands smaller, as .ic-spark does: a star among the letters.
    const icon = size * 1.2, side = p => (p.icon === 'spark' ? size * 0.8 : icon);
    const widths = parts.map(p => (typeof p === 'string' ? g.measureText(p).width : side(p)));
    const total = widths.reduce((a, b) => a + b, 0), align = g.textAlign;
    const from = align === 'left' || align === 'start' ? x : align === 'right' || align === 'end' ? x - total : x - total / 2;
    const at = widths.map((w, i) => from + widths.slice(0, i).reduce((a, b) => a + b, 0));
    g.textAlign = 'left';
    // Every outline first, so no word's outline falls over its neighbour.
    if (stroke) parts.forEach((p, i) => { if (typeof p === 'string') g.strokeText(p, at[i], y); });
    if (fill) {
      parts.forEach((p, i) => {
        if (typeof p === 'string') g.fillText(p, at[i], y);
        else this.paint(g, p.icon, at[i] + side(p) / 2, y, side(p), { colors });
      });
    }
    g.textAlign = align;
  },

  // Static markup: <span data-icon="map"></span> and text with emoji.
  hydrate(root = document) {
    for (const n of root.querySelectorAll('[data-icon]')) n.replaceChildren(this.node(n.dataset.icon));
    const walker = document.createTreeWalker(root.body || root, NodeFilter.SHOW_TEXT);
    const hits = [];
    for (let t = walker.nextNode(); t; t = walker.nextNode()) if (Icons.has(t.data)) hits.push(t);
    for (const t of hits) t.replaceWith(...this.nodes(t.data));
  },
};

if (typeof module !== 'undefined') module.exports = { Icons };
