'use strict';
// The hex grid of orbs. Pure logic (no DOM), shared by the game, the level
// generator and tools/sim.js. Coordinates are in "board units": an orb is
// 40 units across and the board is 11 orbs wide. Odd-parity rows are shifted
// half an orb to the right and hold one orb fewer, so the board has no gaps.

const GRID = (() => {
  const COLS = 11, D = 40, R = 20;
  return { COLS, D, R, RH: D * Math.sqrt(3) / 2, W: COLS * D };
})();

// Fixed blockers: no colour, never match; removed by their own rule, by a
// Bomb or Comet, or by falling. Mirrors bounce shots, cauldrons fill from pops
// beside them. Nightshade takes one orb beside it at the end of every cast,
// with no warning which; a pop withers only the nightshade right beside it.
// Walled in, with no plain orb beside it to take, nightshade isn't done for:
// after one such cast a piece of it flowers, and if it is still walled in
// after the next, the flower blooms and seeds an orb anywhere in the sky.
// The level generator places them first and the game draws them by hand.
const FIXED_BLOCKERS = new Set(['mirror', 'shade', 'cauldron']);
const CAULDRON_FULL = 3; // orbs popped beside a cauldron before it boils over
const HOURGLASS_BONUS = 3; // casts won for freeing an hourglass orb in time

const NEIGHBORS_SHIFTED = [[0, -1], [0, 1], [-1, 0], [-1, 1], [1, 0], [1, 1]];
const WANDER_REACH = 3; // how many cells a wandering orb can fly each cast
const NEIGHBORS_FLUSH = [[0, -1], [0, 1], [-1, -1], [-1, 0], [1, -1], [1, 0]];
// Neighbour lists depend only on (row shifted?, row, column), so they're built
// once and shared: neighbors() is the hottest call in matching, falling and
// the bot. Callers must treat the returned arrays as read-only.
const NEIGHBOR_CACHE = [[], []]; // [shifted][r][c]

class Board {
  constructor(parity = 0) {
    this.rows = [];
    this.parity = parity;
  }

  clone() {
    const b = new Board(this.parity);
    b.rows = this.rows.map(row => row.map(o => (o ? Board.copyOrb(o) : null)));
    return b;
  }

  // The game-logic fields of an orb (animation fields are left behind).
  static copyOrb(o) {
    return {
      color: o.color, kind: o.kind, lock: o.lock || 0, shift: !!o.shift, crystal: o.crystal || 0,
      veil: !!o.veil, hex: !!o.hex, timer: o.timer || 0, wander: !!o.wander, charge: o.charge || 0, sun: !!o.sun,
      flower: !!o.flower,
    };
  }

  // Turn an orb into a colourless blocker (stone, nightshade), clearing every special.
  static become(o, kind) {
    return Object.assign(o, { kind, color: -1, lock: 0, shift: false, crystal: 0, veil: false, hex: false, timer: 0, wander: false, sun: false, flower: false });
  }

  // Can this orb join a match right now? (Thorns and crystal shells block it.)
  static matchable(o) { return !!o && o.color >= 0 && !o.lock && !o.crystal; }

  isShifted(r) { return ((r + this.parity) & 1) === 1; }
  rowLen(r) { return this.isShifted(r) ? GRID.COLS - 1 : GRID.COLS; }
  valid(r, c) { return r >= 0 && c >= 0 && c < this.rowLen(r); }

  get(r, c) {
    const row = this.rows[r];
    return row && c >= 0 && c < this.rowLen(r) ? row[c] : null;
  }

  set(r, c, orb) {
    while (this.rows.length <= r) this.rows.push(new Array(GRID.COLS).fill(null));
    this.rows[r][c] = orb;
  }

  x(r, c) { return GRID.R + c * GRID.D + (this.isShifted(r) ? GRID.R : 0); }
  y(r) { return GRID.R + r * GRID.RH; }

  neighbors(r, c) {
    const shifted = this.isShifted(r) ? 1 : 0;
    const rows = NEIGHBOR_CACHE[shifted][r] || (NEIGHBOR_CACHE[shifted][r] = []);
    let out = rows[c];
    if (!out) {
      out = [];
      for (const [dr, dc] of shifted ? NEIGHBORS_SHIFTED : NEIGHBORS_FLUSH) if (this.valid(r + dr, c + dc)) out.push([r + dr, c + dc]);
      rows[c] = out;
    }
    return out;
  }

  cells() {
    const out = [];
    for (let r = 0; r < this.rows.length; r++) {
      for (let c = 0; c < this.rowLen(r); c++) {
        const orb = this.rows[r][c];
        if (orb) out.push([r, c, orb]);
      }
    }
    return out;
  }

  // Visit every orb without allocating (used in per-frame loops).
  eachCell(fn) {
    for (let r = 0; r < this.rows.length; r++) {
      const row = this.rows[r], len = this.rowLen(r);
      for (let c = 0; c < len; c++) if (row[c]) fn(r, c, row[c]);
    }
  }

  count(pred = () => true) {
    let n = 0;
    for (const [, , orb] of this.cells()) if (pred(orb)) n++;
    return n;
  }

  isEmpty() { return this.rows.every(row => row.every(o => !o)); }

  lowestRow() {
    for (let r = this.rows.length - 1; r >= 0; r--) {
      if (this.rows[r].some((o, c) => o && c < this.rowLen(r))) return r;
    }
    return -1;
  }

  trim() {
    while (this.rows.length && this.rows[this.rows.length - 1].every(o => !o)) this.rows.pop();
  }

  // Same-colour connected group containing (r, c). Stones and spirits (colour -1)
  // never match, and neither do thorn-locked orbs until their lock is broken.
  group(r, c) {
    const start = this.get(r, c);
    if (!Board.matchable(start)) return [];
    const color = start.color;
    const seen = new Set([r * 64 + c]);
    const stack = [[r, c]];
    const out = [];
    while (stack.length) {
      const [cr, cc] = stack.pop();
      out.push([cr, cc]);
      for (const [nr, nc] of this.neighbors(cr, cc)) {
        const key = nr * 64 + nc;
        if (seen.has(key)) continue;
        const o = this.get(nr, nc);
        if (o && o.color === color && Board.matchable(o)) { seen.add(key); stack.push([nr, nc]); }
      }
    }
    return out;
  }

  // Cells no longer connected (through any orbs) to the ceiling row.
  floating() {
    const seen = new Uint8Array((this.rows.length + 1) * 64);
    const stack = [];
    for (let c = 0; c < this.rowLen(0); c++) {
      if (this.get(0, c)) { seen[c] = 1; stack.push(c); }
    }
    while (stack.length) {
      const key = stack.pop();
      for (const [nr, nc] of this.neighbors(key >> 6, key & 63)) {
        const k = nr * 64 + nc;
        if (!seen[k] && this.get(nr, nc)) { seen[k] = 1; stack.push(k); }
      }
    }
    const out = [];
    for (let r = 0; r < this.rows.length; r++) {
      const row = this.rows[r], len = this.rowLen(r);
      for (let c = 0; c < len; c++) if (row[c] && !seen[r * 64 + c]) out.push([r, c]);
    }
    return out;
  }

  // A shot has just landed at `cell`: crystal shells beside it crack (and
  // shatter at 0), and a hex orb beside it is noted. Runs before matching, so
  // a freshly shattered orb can join the match.
  contact([r, c]) {
    const cracked = [], shattered = [];
    let hexed = false;
    for (const [nr, nc] of this.neighbors(r, c)) {
      const o = this.get(nr, nc);
      if (!o) continue;
      if (o.crystal) { o.crystal--; (o.crystal ? cracked : shattered).push([nr, nc]); }
      if (o.hex) hexed = true;
    }
    return { cracked, shattered, hexed };
  }

  // Orbs were just popped at `cells`: thorns beside them break, veils lift
  // and nightshade withers (once per cast each), and every popped orb beside
  // a cauldron adds to its brew. Withered nightshade and cauldrons that boil
  // over are returned to be removed.
  reactAround(cells) {
    const out = { unlocked: [], unveiled: [], withered: [], overflow: [] };
    const seen = new Set();
    for (const [r, c] of cells) {
      for (const [nr, nc] of this.neighbors(r, c)) {
        const o = this.get(nr, nc);
        if (!o) continue;
        if (o.kind === 'cauldron') {
          if ((o.charge || 0) < CAULDRON_FULL && (o.charge = (o.charge || 0) + 1) >= CAULDRON_FULL) out.overflow.push([nr, nc]);
          continue;
        }
        const key = nr * 64 + nc;
        if (seen.has(key)) continue;
        seen.add(key);
        if (o.lock) { o.lock = 0; out.unlocked.push([nr, nc]); }
        if (o.veil) { o.veil = false; out.unveiled.push([nr, nc]); }
        if (o.kind === 'shade') out.withered.push([nr, nc]);
      }
    }
    return out;
  }

  // Of `cells`, the cauldrons with brew in them: one that falls or is blasted
  // tips over and pays out as if it had boiled over.
  brewing(cells) {
    return cells.filter(([r, c]) => { const o = this.get(r, c); return o?.kind === 'cauldron' && o.charge > 0; });
  }

  // Shifting orbs take on the next colour still in play after every cast.
  shiftColors(colors) {
    if (!colors.length) return 0;
    let n = 0;
    this.eachCell((r, c, o) => {
      if (!o.shift || o.color < 0) return;
      const i = colors.indexOf(o.color);
      o.color = colors[(i + 1) % colors.length];
      n++;
    });
    return n;
  }

  // End of a cast: hourglasses tick (and turn to stone at 0), nightshade
  // spreads into one orb (or, walled in, flowers and then blooms), shifting
  // orbs recolour and wandering orbs hop.
  endOfCast(rng, colors) {
    const out = { petrified: [], spread: [], budded: [], bloomed: [], hops: [], loose: [], shifted: 0 };
    this.eachCell((r, c, o) => {
      if (o.timer > 0 && --o.timer === 0) {
        Board.become(o, 'stone');
        out.petrified.push([r, c]);
      }
    });
    // Nightshade: one plain, coloured orb beside it, each as likely as any other.
    const targets = [], seen = new Set(), shades = [];
    let flower = null;
    this.eachCell((r, c, o) => {
      if (o.kind !== 'shade') return;
      shades.push([r, c]);
      if (o.flower) flower = [r, c];
      for (const [nr, nc] of this.neighbors(r, c)) {
        const t = this.get(nr, nc), k = nr * 64 + nc;
        if (!t || seen.has(k) || t.kind !== 'n' || t.color < 0) continue;
        seen.add(k);
        targets.push([nr, nc]);
      }
    });
    const plain = o => o.kind === 'n' && o.color >= 0;
    if (targets.length) {
      const [tr, tc] = targets[Math.floor(rng() * targets.length)];
      Board.become(this.get(tr, tc), 'shade');
      out.spread.push([tr, tc]);
      if (flower) this.get(flower[0], flower[1]).flower = false; // no longer walled in: it closes
    } else if (flower) {
      // Still walled in: the flower blooms, seeding nightshade anywhere.
      const anywhere = this.cells().filter(([, , o]) => plain(o));
      this.get(flower[0], flower[1]).flower = false;
      if (anywhere.length) {
        const [tr, tc] = anywhere[Math.floor(rng() * anywhere.length)];
        Board.become(this.get(tr, tc), 'shade');
        out.bloomed.push([flower, [tr, tc]]);
      }
    } else if (shades.length && this.cells().some(([, , o]) => plain(o))) {
      // Walled in for the first time: a piece of it flowers.
      const [fr, fc] = shades[Math.floor(rng() * shades.length)];
      this.get(fr, fc).flower = true;
      out.budded.push([fr, fc]);
    }
    out.shifted = this.shiftColors(colors);
    out.hops = this.wander(rng);
    out.loose = out.hops.length ? this.floating() : []; // left hanging by a wanderer: they fall
    return out;
  }

  // Wandering orbs fly up to WANDER_REACH cells after every cast. Each, in
  // order of preference: lands on an empty cell in reach that leaves nothing
  // hanging; failing that, trades places with a plain orb in reach (flying
  // past it, so the sky keeps its shape); failing both, lands where the
  // fewest orbs are left hanging, and those fall (endOfCast returns them as
  // `loose`). It never flies below the lowest row, and it stays put only when
  // nothing in reach is empty or plain (walled in by tombstones and the like).
  // Orbs an earlier wanderer has already shaken loose are falling: they don't
  // count against a later one's landing, aren't traded with, and a wanderer
  // among them falls rather than flies.
  // Returns [[from, to], ...]; a trade adds true and the orb traded with.
  wander(rng) {
    const movers = this.cells().filter(([, , o]) => o.wander);
    const hops = [];
    const take = list => list.splice(Math.floor(rng() * list.length), 1)[0];
    const key = ([a, b]) => a * 64 + b;
    for (const [r, c, o] of movers) {
      if (this.get(r, c) !== o) continue;
      const hanging = new Set(this.floating().map(key));
      if (hanging.has(key([r, c]))) continue;
      const fresh = () => this.floating().filter(k => !hanging.has(key(k))).length;
      const near = this.within(r, c, WANDER_REACH);
      const options = near.filter(([nr, nc]) => !this.get(nr, nc));
      let risky = null, worst = Infinity, moved = false;
      this.rows[r][c] = null;
      while (options.length) { // try every empty cell in reach, in random order
        const [nr, nc] = take(options);
        if (nr !== 0 && !this.neighbors(nr, nc).some(([a, b]) => this.get(a, b))) continue;
        this.rows[nr][nc] = o;
        const loose = fresh();
        this.rows[nr][nc] = null;
        if (!loose) { this.rows[nr][nc] = o; hops.push([[r, c], [nr, nc]]); moved = true; break; }
        if (loose < worst) { risky = [nr, nc]; worst = loose; }
      }
      this.rows[r][c] = o;
      if (moved) { this.rows[r][c] = null; continue; }
      const mates = near.filter(([a, b]) => { const t = this.get(a, b); return t && t.kind === 'n' && !t.wander && !hanging.has(key([a, b])); });
      if (mates.length) {
        const [a, b] = take(mates);
        const mate = this.get(a, b);
        this.rows[r][c] = mate;
        this.rows[a][b] = o;
        hops.push([[r, c], [a, b], true, mate]);
      } else if (risky) {
        this.rows[r][c] = null;
        this.rows[risky[0]][risky[1]] = o;
        hops.push([[r, c], risky]);
      }
    }
    return hops;
  }

  // Every cell 1..steps moves from (r, c), going no lower than the lowest
  // occupied row (or r, if that is lower).
  within(r, c, steps) {
    const floor = Math.max(r, this.lowestRow());
    const seen = new Set([r * 64 + c]), out = [];
    let ring = [[r, c]];
    for (let s = 0; s < steps; s++) {
      const next = [];
      for (const [a, b] of ring) {
        for (const [na, nb] of this.neighbors(a, b)) {
          const k = na * 64 + nb;
          if (na > floor || seen.has(k)) continue;
          seen.add(k); next.push([na, nb]); out.push([na, nb]);
        }
      }
      ring = next;
    }
    return out;
  }

  remove(list) {
    for (const [r, c] of list) if (this.rows[r]) this.rows[r][c] = null;
  }

  // Push a new row in at the top (the "veil descends"). fill(c) returns an orb or null.
  pushRowTop(fill) {
    this.parity ^= 1;
    const row = new Array(GRID.COLS).fill(null);
    for (let c = 0; c < this.rowLen(0); c++) row[c] = fill(c);
    this.rows.unshift(row);
  }

  // Follow a shot fired from (x, y) at `angle` (radians; PI/2 = straight up) with
  // the grid's top edge drawn at offsetY. Returns the polyline and landing cell.
  // With opts.pierce the shot flies through orbs to the ceiling, listing them in `hits`.
  // opts.walls caps the wall bounces: at the next wall the shot burns out there
  // (cell null, burnout true).
  //
  // Skill shots (`slips`): squeezing between two orbs that don't touch, through
  // a gap narrower than an orb. Orbs that touch always stop a shot.
  //
  // opts.memo (a Map the caller keeps) skips the free flight below the orbs:
  // until the shot is within reach of the lowest occupied row its path cannot
  // depend on the board, so the state at each row line is recorded once and
  // later traces at the same angle resume from it. Results are bit-identical;
  // the bot traces ~36 angles per move, and most steps are open sky.
  trace(x, y, angle, offsetY, opts = {}) {
    const { W, R, D, RH } = GRID;
    let dx = Math.cos(angle), dy = -Math.sin(angle);
    let points = [{ x, y }];
    const step = opts.step || R / 3;
    const hitDist2 = (D * (opts.pierce ? 0.95 : 0.78)) ** 2;
    const hits = [], pierced = new Set();
    const sides = new Map(), slips = []; // skill shots: which side of each tight gap the shot is on
    const mirrors = []; // where the shot glanced off a lunar mirror
    let bounces = 0, walls = 0;
    let i = 0, resume = false, marks = null;
    if (opts.memo && !opts.pierce) {
      const key = `${x}|${y}|${angle}|${offsetY}|${step}`;
      marks = opts.memo.get(key);
      if (!marks) opts.memo.set(key, (marks = []));
      const reach = this.lowestRow() + 1; // rows rr-1..rr+1 are checked each step
      const m = marks.find(k => k.rr <= reach);
      if (m) ({ x, y, dx, dy, i } = m), (points = m.points.slice()), (resume = true);
    }
    for (; i < 6000; i++) {
      if (resume) resume = false;
      else {
        x += dx * step;
        y += dy * step;
        if (x < R || x > W - R) {
          const wx = x < R ? R : W - R;
          if (opts.walls !== undefined && walls >= opts.walls) {
            y -= dy * ((x - wx) / dx); // back to where it met the wall
            x = wx;
            points.push({ x, y });
            return { points, hits, cell: null, burnout: true };
          }
          walls++;
          x = 2 * wx - x; dx = -dx; points.push({ x: wx, y });
        }
        if (y - R <= offsetY) {
          y = offsetY + R;
          points.push({ x, y });
          return opts.pierce ? { points, hits, cell: null } : { points, cell: this.snap(x, y, offsetY), slips, mirrors };
        }
      }
      const rr = Math.round((y - offsetY - R) / RH);
      // Still in free flight (nothing touched yet): remember the first state on each new row line.
      if (marks && !bounces && !slips.length && (!marks.length || rr < marks[marks.length - 1].rr)) {
        marks.push({ rr, x, y, dx, dy, i, points: points.slice() });
      }
      let touching = null, near = null;
      for (let r = Math.max(0, rr - 1); r <= rr + 1; r++) {
        const row = this.rows[r];
        if (!row) continue;
        const by = this.y(r) + offsetY;
        if (Math.abs(by - y) >= D) continue;
        const shift = this.isShifted(r) ? R : 0;
        const cc = Math.round((x - R - shift) / D);
        const len = this.rowLen(r);
        for (let c = Math.max(0, cc - 1); c <= Math.min(len - 1, cc + 1); c++) {
          if (!row[c]) continue;
          const key = r * 64 + c;
          const bx = this.x(r, c);
          const d2 = (bx - x) ** 2 + (by - y) ** 2;
          if (d2 >= hitDist2) {
            if (d2 < D * D && !opts.pierce) (near ||= []).push({ key, x: bx, y: by });
            continue;
          }
          if (opts.pierce) {
            if (!pierced.has(key)) { pierced.add(key); hits.push([r, c]); }
            continue;
          }
          (touching ||= []).push([r, c]);
        }
      }
      if (touching) {
        // Lunar mirror: the nearest orb touched is a mirror, so the shot glances
        // off it (as long as it still heads upwards).
        let closest = null, nd = Infinity;
        for (const [r, c] of touching) {
          const d = (this.x(r, c) - x) ** 2 + (this.y(r) + offsetY - y) ** 2;
          if (d < nd) { nd = d; closest = [r, c]; }
        }
        if (this.get(closest[0], closest[1]).kind === 'mirror' && bounces < 4) {
          const mx = this.x(closest[0], closest[1]), my = this.y(closest[0]) + offsetY;
          const len = Math.sqrt(nd) || 1;
          const nx = (x - mx) / len, ny = (y - my) / len;
          const dot = dx * nx + dy * ny;
          const rx = dx - 2 * dot * nx, ry = dy - 2 * dot * ny;
          if (ry < -0.2) {
            bounces++;
            x = mx + nx * (Math.sqrt(hitDist2) + 0.5);
            y = my + ny * (Math.sqrt(hitDist2) + 0.5);
            points.push({ x, y });
            mirrors.push({ x, y, cell: closest });
            dx = rx; dy = ry;
            continue;
          }
        }
        points.push({ x, y });
        return { points, cell: this.snap(x, y, offsetY), slips, mirrors };
      }
      if (near && near.length > 1) this.squeeze(near, x, y, sides, slips);
    }
    return { points, cell: null, hits };
  }

  // A skill shot: the shot crossed the line between two orbs that don't touch
  // but stand closer than two orbs' width (√3 orbs apart, centre to centre).
  // `near` lists the orbs within one orb's width of the shot; `sides` remembers
  // which side of each such gap the shot was on (0 once crossed).
  squeeze(near, x, y, sides, slips) {
    const { D } = GRID;
    for (let i = 0; i < near.length; i++) {
      for (let j = i + 1; j < near.length; j++) {
        const a = near[i], b = near[j];
        const gap2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
        if (gap2 < (1.5 * D) ** 2 || gap2 > (1.9 * D) ** 2) continue;
        const key = a.key < b.key ? a.key * 4096 + b.key : b.key * 4096 + a.key;
        const side = Math.sign((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x));
        const was = sides.get(key);
        if (was === undefined) sides.set(key, side);
        else if (was && side && side !== was) {
          sides.set(key, 0);
          slips.push({ x, y });
        }
      }
    }
  }

  // Nearest empty cell to (x, y) that is attached to the ceiling or another orb.
  snap(x, y, offsetY) {
    const r0 = Math.round((y - offsetY - GRID.R) / GRID.RH);
    let best = null, bestD = Infinity;
    for (let r = Math.max(0, r0 - 1); r <= r0 + 1; r++) {
      for (let c = 0; c < this.rowLen(r); c++) {
        if (this.get(r, c)) continue;
        // Distance first: the attachment test is the costly part.
        const d = (x - this.x(r, c)) ** 2 + (y - offsetY - this.y(r)) ** 2;
        if (d >= bestD) continue;
        if (r === 0 || this.neighbors(r, c).some(([a, b]) => this.get(a, b))) { bestD = d; best = [r, c]; }
      }
    }
    if (best) return best;
    const r = Math.max(0, r0);
    return [r, U.clamp(Math.round((x - GRID.R - (this.isShifted(r) ? GRID.R : 0)) / GRID.D), 0, this.rowLen(r) - 1)];
  }
}

if (typeof module !== 'undefined') module.exports = { GRID, Board, FIXED_BLOCKERS, HOURGLASS_BONUS };
