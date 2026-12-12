'use strict';
// A small bubble-shooter bot. The level generator uses it to self-calibrate:
// every new level is played once by a "typical player" bot, and the number of
// casts and the star thresholds are set from how it did. tools/sim.js also
// uses it to check the balance across hundreds of levels.

// Points, shared by the game and the bot so the two can never drift apart.
const Scoring = {
  POP: 10, // each orb popped
  // Each orb dropped: three popped orbs' worth, four in a big drop (5 or more at once).
  drop: n => (n >= 5 ? 40 : 30),
  // One cast's orbs, before any multiplier.
  cast: (popped, dropped) => popped * Scoring.POP + dropped * Scoring.drop(dropped),
  SPIRIT: 100, // per familiar freed
  CAST_LEFT: 100, // per cast still in hand at the win (not ones bought to keep going)
  // The combo is its own multiplier, in whole steps: ×1 for the first cast
  // that pops or drops something, ×2 for the next, up to ×5. A miss (a cast
  // that clears nothing) costs a step and a second miss in a row ends it; a
  // skill shot that clears nothing holds it.
  COMBO_MAX: 5,
  mult: combo => Math.max(1, Math.min(combo, Scoring.COMBO_MAX)),
  // The combo after a cast: state is { combo, slipped } (slipped: the last cast missed).
  step({ combo = 0, slipped = false } = {}, hit, skill = false) {
    if (hit) return { combo: Math.min(Scoring.COMBO_MAX, combo + 1), slipped: false };
    if (skill) return { combo, slipped };
    if (slipped || combo <= 1) return { combo: 0, slipped: false };
    return { combo: combo - 1, slipped: true };
  },
  POWER_MIN: 2, // a Comet or Moon Bomb pays at least ×2, or the combo if it is more
  SKILL: 2, // a skill shot doubles its cast…
  SKILL_BONUS: 150, // …and pays this for each gap threaded
  // What one cast pays, with the combo it ends on. power: a Comet or Moon
  // Bomb, whose orbs all count as dropped. skill: gaps threaded. Returns the
  // multiplier and each orb's points too, for the game to show.
  pay({ popped = 0, dropped = 0, combo = 0, power = false, skill = 0, spirits = 0 }) {
    const cleared = popped + dropped;
    const mult = power ? Math.max(Scoring.POWER_MIN, Scoring.mult(combo)) : Scoring.mult(combo) * (skill ? Scoring.SKILL : 1);
    const popEach = (power ? Scoring.drop(cleared) : Scoring.POP) * mult;
    const dropEach = (power ? Scoring.drop(cleared) : Scoring.drop(dropped)) * mult;
    const total = popped * popEach + dropped * dropEach + spirits * Scoring.SPIRIT + skill * Scoring.SKILL_BONUS;
    return { mult, popEach, dropEach, total };
  },
};

const Solver = {
  // Reference phone layout (board units).
  H: 760,
  get shooterX() { return GRID.W / 2; },
  get shooterY() { return this.H - 62; },
  get dangerY() { return this.shooterY - 66; },

  offsetFor(board, level) {
    if (level.layout !== 'reveal') return 0;
    const low = board.lowestRow();
    if (low < 0) return 0;
    return -Math.max(0, board.y(low) + GRID.R - (this.dangerY - 120));
  },

  pickColor(board, level, rng, off) {
    let pool = board.cells().filter(([r, , o]) => o.color >= 0 && board.y(r) + off > -GRID.R);
    if (!pool.length) pool = board.cells().filter(([, , o]) => o.color >= 0);
    if (!pool.length) return level.palette[0];
    if (rng() < level.helpfulness) {
      const low = Math.max(...pool.map(([r]) => r));
      return U.pick(rng, pool.filter(([r]) => r >= low - 2))[2].color;
    }
    return U.pick(rng, [...new Set(pool.map(([, , o]) => o.color))]);
  },

  // How good a move looks (used by the bot and by the game's hints).
  moveValue: res => res.popped + res.dropped * 1.6 + res.spirits * 8 + res.same * 0.35,

  // Score a placement without changing the board (place, test, undo).
  evaluate(board, cell, color) {
    const [r, c] = cell;
    board.set(r, c, { color, kind: 'n' });
    const g = board.group(r, c);
    let out;
    if (g.length >= 3) {
      const saved = g.map(([a, b]) => board.get(a, b));
      board.remove(g);
      const fl = board.floating();
      let spirits = 0;
      for (const [a, b] of fl) if (board.get(a, b).kind === 'spirit') spirits++;
      g.forEach(([a, b], i) => board.set(a, b, saved[i]));
      out = { popped: g.length, dropped: fl.length, spirits, same: 0, row: r };
    } else {
      out = { popped: 0, dropped: 0, spirits: 0, same: g.length - 1, row: r };
    }
    // Cracking crystal shells is progress too.
    for (const [a, b] of board.neighbors(r, c)) if (board.get(a, b)?.crystal) out.same += 0.6;
    board.rows[r][c] = null;
    return out;
  },

  // Play one shot for real, with the same obstacle rules as the game.
  // `bonus` counts hourglass orbs freed in time (each worth extra casts).
  // A cursed shot lands as a hex orb (and stays one unless it pops).
  resolve(board, cell, color, cursed = false) {
    const [r, c] = cell;
    board.set(r, c, cursed ? { color, kind: 'n', hex: true } : { color, kind: 'n' });
    const contact = board.contact(cell);
    const g = board.group(r, c);
    let popped = 0, spirits = 0, same = 0, bonus = 0;
    const timed = cells => cells.reduce((n, [a, b]) => n + (board.get(a, b)?.timer > 0 ? 1 : 0), 0);
    if (g.length >= 3) {
      bonus += timed(g);
      board.remove(g);
      const re = board.reactAround(g);
      board.remove(re.withered);
      board.remove(re.overflow);
      popped = g.length + re.withered.length + re.overflow.length;
    } else same = board.neighbors(r, c).filter(([a, b]) => board.get(a, b)?.color === color).length;
    const fl = board.floating();
    for (const [a, b] of fl) if (board.get(a, b).kind === 'spirit') spirits++;
    bonus += timed(fl);
    board.remove(fl);
    board.trim();
    return { popped, dropped: fl.length, spirits, same, row: r, bonus, hexed: contact.hexed && !popped };
  },

  // Play a level. skill 1 = always the best move; lower picks among a wider
  // slice of decent moves. Returns { won, used, score (before end bonus) }.
  // hourglass: whether hourglasses brought down in time add casts (they do
  // in the game); without, maxShots counts every cast.
  play(level, { skill = 0.7, seed = 1, angles = 32, maxShots = 400, hourglass = true } = {}) {
    const rng = U.rng(seed);
    const board = level.board.clone();
    let used = 0, score = 0, combo = {}, since = 0, credit = 0;
    let cur = this.pickColor(board, level, rng, this.offsetFor(board, level));
    let next = this.pickColor(board, level, rng, this.offsetFor(board, level));
    let cursed = false, nextCursed = false; // hexed (see Game.curse): the curse goes where the orb goes
    const goal = () => (level.objective === 'rescue' ? board.count(o => o.kind === 'spirit') === 0 : board.isEmpty());
    const done = won => ({ won, used: Math.max(1, used - credit), score, left: board.count() });
    const list = [];
    for (let i = 0; i < angles; i++) list.push(0.14 + (Math.PI - 0.28) * (i / (angles - 1)));
    const memo = new Map(); // free-flight paths, shared by every trace this game (see Board.trace)

    while (used < maxShots + credit) {
      if (goal()) return done(true);
      const off = this.offsetFor(board, level);
      const options = [];
      const cells = new Map();
      for (const a of list) {
        const tr = board.trace(this.shooterX, this.shooterY, a, off, { step: GRID.R / 2, memo });
        if (tr.cell) cells.set(tr.cell[0] * 64 + tr.cell[1], tr.cell);
      }
      for (const [color, swap] of [[cur, false], [next, true]]) {
        if (swap && next === cur) continue;
        for (const cell of cells.values()) {
          const res = this.evaluate(board, cell, color);
          options.push({ swap, cell, value: this.moveValue(res) + res.row * 0.02 + rng() * 0.05 });
        }
      }
      if (!options.length) break;
      options.sort((x, y) => y.value - x.value);
      const slice = Math.max(1, Math.ceil(options.length * (1 - skill) * 0.5));
      const choice = options[Math.floor(rng() * slice)];
      if (choice.swap) { [cur, next] = [next, cur]; [cursed, nextCursed] = [nextCursed, cursed]; }
      const res = this.resolve(board, choice.cell, cur, cursed);
      used++;
      if (hourglass) credit += res.bonus * HOURGLASS_BONUS;
      combo = Scoring.step(combo, res.popped + res.dropped > 0);
      score += Scoring.pay({ popped: res.popped, dropped: res.dropped, combo: combo.combo, spirits: res.spirits }).total;
      cur = next;
      cursed = nextCursed;
      const present = new Set(board.cells().filter(([, , o]) => o.color >= 0).map(([, , o]) => o.color));
      const eoc = board.endOfCast(rng, level.palette.filter(k => present.has(k)));
      if (eoc.loose.length) { board.remove(eoc.loose); board.trim(); } // shaken loose by a wanderer: no hourglass casts, as in the game
      next = this.pickColor(board, level, rng, this.offsetFor(board, level));
      nextCursed = false;
      // An orb whose colour has left the sky is swapped for a fresh one, as in the game (curse and all).
      if (present.size && !present.has(cur)) { cur = this.pickColor(board, level, rng, this.offsetFor(board, level)); cursed = false; }
      // Hexed: the next orb turns a colour in the sky, other than its own, and is cursed.
      if (res.hexed) {
        const pool = present.size ? [...present] : level.palette, others = pool.filter(k => k !== cur);
        cur = U.pick(rng, others.length ? others : pool);
        cursed = true;
      }
      since++;
      if (level.descendEvery && since >= level.descendEvery && !goal()) {
        since = 0;
        const cols = [...present];
        board.pushRowTop(() => ({ color: cols.length ? U.pick(rng, cols) : 0, kind: 'n' }));
      }
      if (level.layout !== 'reveal') {
        const low = board.lowestRow();
        if (low >= 0 && board.y(low) + GRID.R > this.dangerY) return { ...done(false), danger: true };
      }
    }
    return done(goal());
  },
};

if (typeof module !== 'undefined') module.exports = { Solver, Scoring };
