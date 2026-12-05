'use strict';
// A small bubble-shooter bot. The level generator uses it to self-calibrate:
// every new level is played once by a "typical player" bot, and the number of
// casts and the star thresholds are set from how it did. tools/sim.js also
// uses it to check the balance across hundreds of levels.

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
    board.rows[r][c] = null;
    return out;
  },

  resolve(board, cell, color) {
    const [r, c] = cell;
    board.set(r, c, { color, kind: 'n' });
    const g = board.group(r, c);
    let popped = 0, spirits = 0, same = 0;
    if (g.length >= 3) { board.remove(g); board.unlockAround(g); popped = g.length; }
    else same = board.neighbors(r, c).filter(([a, b]) => board.get(a, b)?.color === color).length;
    const fl = board.floating();
    for (const [a, b] of fl) if (board.get(a, b).kind === 'spirit') spirits++;
    board.remove(fl);
    board.trim();
    return { popped, dropped: fl.length, spirits, same, row: r };
  },

  // Play a level. skill 1 = always the best move; lower picks among a wider
  // slice of decent moves. Returns { won, used, score (before end bonus) }.
  play(level, { skill = 0.7, seed = 1, angles = 32, maxShots = 400 } = {}) {
    const rng = U.rng(seed);
    const board = level.board.clone();
    let used = 0, score = 0, combo = 0, since = 0;
    let cur = this.pickColor(board, level, rng, this.offsetFor(board, level));
    let next = this.pickColor(board, level, rng, this.offsetFor(board, level));
    const goal = () => (level.objective === 'rescue' ? board.count(o => o.kind === 'spirit') === 0 : board.isEmpty());
    const list = [];
    for (let i = 0; i < angles; i++) list.push(0.14 + (Math.PI - 0.28) * (i / (angles - 1)));

    while (used < maxShots) {
      if (goal()) return { won: true, used, score, left: board.count() };
      const off = this.offsetFor(board, level);
      const options = [];
      const cells = new Map();
      for (const a of list) {
        const tr = board.trace(this.shooterX, this.shooterY, a, off, { step: GRID.R / 2 });
        if (tr.cell) cells.set(tr.cell[0] * 64 + tr.cell[1], tr.cell);
      }
      for (const [color, swap] of [[cur, false], [next, true]]) {
        if (swap && next === cur) continue;
        for (const cell of cells.values()) {
          const res = this.evaluate(board, cell, color);
          options.push({ swap, cell, value: res.popped + res.dropped * 1.6 + res.spirits * 8 + res.same * 0.35 + res.row * 0.02 + rng() * 0.05 });
        }
      }
      if (!options.length) break;
      options.sort((x, y) => y.value - x.value);
      const slice = Math.max(1, Math.ceil(options.length * (1 - skill) * 0.5));
      const choice = options[Math.floor(rng() * slice)];
      if (choice.swap) [cur, next] = [next, cur];
      const res = this.resolve(board, choice.cell, cur);
      used++;
      combo = res.popped ? combo + 1 : 0;
      score += Math.round((res.popped * 10 + res.dropped * 20 + (res.dropped >= 5 ? res.dropped * 10 : 0)) * (1 + 0.25 * Math.max(0, combo - 1)) + res.spirits * 100);
      cur = next;
      const present = new Set(board.cells().filter(([, , o]) => o.color >= 0).map(([, , o]) => o.color));
      board.shiftColors(level.palette.filter(k => present.has(k)));
      next = this.pickColor(board, level, rng, this.offsetFor(board, level));
      if (present.size && !present.has(cur)) cur = this.pickColor(board, level, rng, this.offsetFor(board, level));
      since++;
      if (level.descendEvery && since >= level.descendEvery && !goal()) {
        since = 0;
        const cols = [...present];
        board.pushRowTop(() => ({ color: cols.length ? U.pick(rng, cols) : 0, kind: 'n' }));
      }
      if (level.layout !== 'reveal') {
        const low = board.lowestRow();
        if (low >= 0 && board.y(low) + GRID.R > this.dangerY) return { won: false, used, score, danger: true };
      }
    }
    return { won: goal(), used, score, left: board.count() };
  },
};

if (typeof module !== 'undefined') module.exports = { Solver };
