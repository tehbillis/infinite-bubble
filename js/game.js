'use strict';
// The bubble-shooter itself: aiming, flight, matching, scoring and all the
// juicy animation. The UI talks to it through `hooks` and a few methods.

const SHOT_SPEED = 2100; // board units per second
const COMET_BOUNCES = 1; // wall bounces before a comet burns out
const POP_STAGGER = 0.028;
const CAULDRON_DUST = 20; // stardust for a cauldron's brew when the launcher and the bank are both full (a Prism costs 40)
const VEIL_LIFT = 0.8; // seconds a veil takes to lift once a pop beside it breaks it

class Game {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.hooks = hooks;
    this.W = GRID.W;
    this.H = 760;
    this.active = false;
    this.paused = false;
    this.t = 0;
    this.aim = { angle: Math.PI / 2, valid: false, down: false, trace: null, traceAngle: null };
    this.bindInput();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
  }

  // ---------- Setup ----------
  start(level, opts = {}) {
    this.level = level;
    this.theme = this.hooks.theme();
    this.board = level.board;
    for (const [r, , orb] of this.board.cells()) this.prepOrb(orb, r * 0.045 + Math.random() * 0.18);
    this.score = 0;
    this.pendingPts = 0; // dropped orbs' points, shown as each one lands on the floor
    this.shots = level.shots;
    this.shotsTotal = level.shots;
    this.combo = 0; // the combo's multiplier (Scoring.step)
    this.comboSlip = false; // the last cast missed: one more miss ends the combo
    this.chain = 0; // casts that cleared something in this combo
    this.bestCombo = 0;
    this.bestChain = 0;
    // The powerups this player has opened (js/storage.js POWERUPS `from`), and
    // whether the Cosmic Meter has opened for them yet.
    this.open = opts.powerups || POWERUP_IDS;
    this.meterOn = opts.meter !== false;
    this.meter = this.meterOn ? opts.meterStart || 0 : 0;
    this.meterShown = this.meter; // the arc eases toward the meter
    this.spiritsTotal = level.spirits;
    this.orbsTotal = this.board.count();
    // Festival collectibles ride on a few plain orbs (looks only: the level
    // plays exactly as calibrated).
    // tokenMult: a blessed win counts double; tokenGreat: one is worth GREAT_VALUE.
    this.token = opts.token || null;
    this.tokens = 0;
    this.tokenMult = opts.tokenMult || 1;
    this.tokenOrbs = 0;
    this.tokenGreat = false;
    // A practice sky brings its own (tokenCount 0): they count too.
    const own = this.board.cells().reduce((sum, [, , o]) => sum + (o.token || 0), 0);
    this.tokensTotal = this.token ? own + this.placeTokens(opts.tokenCount ?? 4, opts.tokenGreat) : 0;
    this.freed = 0;
    this.stardust = 0;
    this.popped = 0;
    this.dropped = 0;
    this.maxDrop = 0;
    this.goldens = 0;
    this.powerupsUsed = 0;
    this.lostT = 0;
    this.won = false;
    this.saidOneLeft = false;
    this.saidLastCast = false;
    this.fireworkT = 0;
    this.idleT = 0;
    this.hint = null;
    this.shotsFired = 0;
    this.castsSpent = 0; // casts taken from the level's allowance (powerups launch free)
    this.playT = 0; // seconds spent playing: not the intro, the pause menu or the win
    this.sinceDescend = 0;
    this.foresight = 0;
    this.loaded = null; // powerup loaded into the launcher
    this.loadedFree = false; // true when it came from the Cosmic Meter
    this.banked = null; // { id, free }: a powerup parked in the "next" slot
    this.advanced = false; // the last cast was an orb, so the orbs moved up a slot
    this.stepBack = false; // the launcher's orb waits in the next slot behind a free powerup
    this.skillShots = 0;
    this.eclipse = false; // the sky is dark until the sun orb is freed
    this.sinceEclipse = 0;
    this.sunFreed = false;
    this.proj = null;
    this.pops = [];
    this.falls = [];
    this.parts = [];
    this.texts = [];
    this.banner = null;
    this.shake = 0;
    this.slowmo = 0; // hit-stop: time runs slow for a beat after a big clear
    this.comboAnim = 0;
    this.warnedDanger = false;
    this.descendAnim = 0;
    this.usedShot = false;
    this.continues = 0;
    this.bought = 0; // casts bought to keep going: they don't pay at the win
    this.active = true;
    this.paused = false;
    this.resize();
    this.scrollY = 0;
    this.phase = 'intro';
    this.introT = 0;
    this.introHold = !!opts.holdIntro; // wait for "Got it" before play starts
    this.introWait = false; // a lesson is up first: the intro's clock waits for it
    this.hints = opts.hints !== false; // a suggested cast after a pause (a setting)
    this.introLen = level.layout === 'reveal' ? 2.6 : 1.4;
    this.queue = [...(level.queue || [])]; // a tutorial sky deals its first orbs in order
    this.swapped = false;
    this.current = this.makeShot();
    this.next = this.makeShot();
    this.emitHud();
  }

  stop() { this.active = false; this.proj = null; }

  // Put collectibles on n plain orbs (one of them great, if asked). o.token is
  // what the orb is worth; returns what they are all worth together.
  placeTokens(n, great = false) {
    const pool = this.board.cells().filter(([, , o]) => o.kind === 'n' && o.color >= 0 && !o.lock && !o.crystal && !o.veil && !o.timer && !o.hex && !o.shift && !o.wander);
    const picked = U.shuffle(Math.random, pool).slice(0, n);
    picked.forEach(([, , o], i) => { o.token = (great && i === 0 ? FESTIVAL_RULES.GREAT_VALUE : 1) * this.tokenMult; });
    this.tokenOrbs = picked.length;
    this.tokenGreat = great && picked.length > 0;
    return picked.reduce((sum, [, , o]) => sum + o.token, 0);
  }

  // The intro card was read: start play (after any reveal pan finishes).
  dismissIntro() {
    if (this.phase !== 'intro') return;
    this.introHold = false;
    this.introWait = false;
    this.introT = Math.max(this.introT, this.introLen - 0.25);
    this.onIntroSkip?.();
  }

  prepOrb(orb, delay = 0) {
    orb.s = delay > 0 ? 0 : 1;
    orb.delay = delay;
    orb.wx = orb.wy = orb.vx = orb.vy = 0;
    orb.ph = Math.random() * Math.PI * 2;
    return orb;
  }

  resize() {
    const parent = this.canvas.parentElement;
    const cssW = parent.clientWidth, cssH = parent.clientHeight;
    if (!cssW || !cssH) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.canvas.style.width = cssW + 'px';
    this.canvas.style.height = cssH + 'px';
    this.scale = cssW / this.W;
    this.H = cssH / this.scale;
    this.shooterX = this.W / 2;
    this.shooterY = this.H - 62;
    this.nextX = this.W / 2 - 108;
    this.nextY = this.H - 34;
    this.dangerY = this.shooterY - 66;
    if (this.theme) Sprites.reset(this.theme, GRID.R * this.scale * this.dpr);
    this.aim.trace = null;
    this.drawnPaused = false; // resizing clears the canvas: draw it again
  }

  setTheme(theme) {
    this.theme = theme;
    Sprites.reset(theme, GRID.R * this.scale * this.dpr);
  }

  offsetY() { return -this.scrollY; }

  targetScroll() {
    if (this.level.layout !== 'reveal') return 0;
    const low = this.board.lowestRow();
    if (low < 0) return 0;
    const bottom = this.board.y(low) + GRID.R;
    return Math.max(0, bottom - (this.dangerY - 120));
  }

  // ---------- Shot colours ----------
  // Colours still on the board.
  presentColors() {
    const set = new Set();
    this.board.eachCell((r, c, o) => { if (o.color >= 0) set.add(o.color); });
    return set;
  }

  // Same rule as the bot that calibrated the level, so its cast counts hold.
  pickColor() { return Solver.pickColor(this.board, this.level, Math.random, this.offsetY()); }

  makeShot() { return { kind: 'n', color: this.queue?.length ? this.queue.shift() : this.pickColor() }; }

  refreshShotColors() {
    const present = this.presentColors();
    if (!present.size) return;
    if (!present.has(this.current.color)) this.current = this.makeShot();
    if (!present.has(this.next.color)) this.next = this.makeShot();
  }

  // ---------- Input ----------
  toLocal(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / this.scale, y: (e.clientY - rect.top) / this.scale };
  }

  bindInput() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => {
      if (!this.active || this.paused) return;
      Sound.unlock();
      c.setPointerCapture?.(e.pointerId);
      const p = this.toLocal(e);
      if (this.phase === 'intro') { this.dismissIntro(); return; }
      if (this.phase === 'frenzy') { this.frenzyFast = true; return; }
      this.idleT = 0;
      this.hint = null;
      this.aim.down = true;
      this.aim.start = p;
      this.aim.moved = false;
      if (this.nearShooter(p)) { this.aim.valid = false; return; }
      this.updateAim(p);
    });
    c.addEventListener('pointermove', e => {
      if (!this.active || this.paused) return;
      const p = this.toLocal(e);
      if (this.aim.down && this.aim.start && Math.hypot(p.x - this.aim.start.x, p.y - this.aim.start.y) > 12) this.aim.moved = true;
      if (this.aim.down || e.pointerType === 'mouse') { this.updateAim(p); this.idleT = 0; if (this.aim.down) this.hint = null; }
    });
    const up = e => {
      if (!this.active || this.paused || !this.aim.down) return;
      this.aim.down = false;
      const p = this.toLocal(e);
      if (!this.aim.moved && this.nearShooter(this.aim.start)) { this.swap(); return; }
      this.updateAim(p);
      if (this.aim.valid && this.phase === 'aim') this.fire();
      if (e.pointerType !== 'mouse') this.aim.valid = false;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', () => { this.aim.down = false; this.aim.valid = false; });
    c.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !this.aim.down) this.aim.valid = false; });
  }

  nearShooter(p) {
    return Math.hypot(p.x - this.nextX, p.y - this.nextY) < 34 || Math.hypot(p.x - this.shooterX, p.y - this.shooterY) < 30;
  }

  updateAim(p) {
    const dy = this.shooterY - p.y, dx = p.x - this.shooterX;
    if (dy < 24) { this.aim.valid = false; return; }
    this.aim.angle = this.threadAim(U.clamp(Math.atan2(dy, dx), 0.13, Math.PI - 0.13));
    this.aim.valid = true;
  }

  // The skill-shot lesson sky (level.skillAssist) helps the aim: within a
  // couple of degrees of a line that slips through a gap into a pop, it snaps
  // onto that line. Real levels never do: there the window is a fraction of a
  // degree. The lines are found again whenever the sky or the orb changes.
  threadAim(angle) {
    if (!this.level.skillAssist || this.loaded) return angle;
    const key = `${this.shotsFired}|${this.current.color}|${this.shooterY}|${this.offsetY()}`;
    if (this.threadKey !== key) {
      this.threadKey = key;
      this.threads = [];
      const off = this.offsetY(), N = 2400;
      let run = null;
      for (let i = 0; i <= N; i++) {
        const a = 0.13 + (Math.PI - 0.26) * (i / N);
        const tr = i < N ? this.board.trace(this.shooterX, this.shooterY, a, off) : {};
        if (tr.cell && tr.slips.length && Solver.evaluate(this.board, tr.cell, this.current.color).popped) run = run ? [run[0], a] : [a, a];
        else if (run) { this.threads.push((run[0] + run[1]) / 2); run = null; }
      }
    }
    return this.threads.find(t => Math.abs(t - angle) < 0.045) ?? angle;
  }

  // Tap the "next" slot. With a powerup loaded, park it there (bank it) and
  // shoot orbs meanwhile; tap again to bring it back.
  swap() {
    if (this.phase !== 'aim') return;
    this.aim.trace = null;
    if (this.loaded || this.banked) {
      // With one powerup, the orb on show changes slots with it: banking brings
      // the pictured next orb up to the launcher, not the orb the powerup hid.
      // After a step back the pictured orb is the launcher's own already.
      if (!this.loaded !== !this.banked && !this.stepBack) [this.current, this.next] = [this.next, this.current];
      const out = this.loaded ? { id: this.loaded, free: this.loadedFree } : null;
      this.loaded = this.banked ? this.banked.id : null;
      this.loadedFree = this.banked ? this.banked.free : false;
      this.banked = out;
      if (out && !this.loaded) this.floatText(this.nextX, this.nextY - 40, 'Banked!', '#9ff3ff', 16);
      this.emitHud();
    } else {
      [this.current, this.next] = [this.next, this.current];
    }
    this.swapped = true;
    this.swapAnim = 1;
    Sound.swap();
    Haptics.buzz(8);
  }

  // What the next slot shows: the banked powerup, or the orb that comes up
  // after the launcher's (after a step back, the launcher's own orb). While an
  // orb is in flight the next one waits in its slot: it moves up when the cast
  // lands, unless a free powerup comes first.
  waiting() {
    if (this.banked) return { kind: this.banked.id };
    if (this.phase === 'fly' && this.advanced) return this.current;
    return this.loaded && this.stepBack ? this.current : this.next;
  }

  // A free powerup that comes at the end of a cast (a Cosmic Charge, a
  // cauldron's brew) goes into the launcher in front of the orb that had just
  // moved up from the next slot: that orb steps back into the next slot,
  // where the player last saw it, and comes up once the powerup is fired. The
  // orb dealt behind it waits out of sight until then.
  loadFree(id) {
    this.loaded = id;
    this.loadedFree = true;
    this.stepBack = this.advanced && !this.banked;
    if (this.stepBack) this.swapAnim = 1;
  }

  // Load an owned powerup (UI checks the inventory). Returns false if not now.
  loadPowerup(id) {
    this.aim.trace = null;
    if (this.phase !== 'aim' && this.phase !== 'intro') return false;
    if (id === 'crystal') {
      this.foresight += 5;
      this.powerupsUsed++;
      Sound.powerup();
      this.floatText(this.shooterX, this.shooterY - 60, 'Foresight ×5', '#d9b8ff', 22);
      this.emitHud();
      return true;
    }
    if (this.loaded) {
      // Bank whatever is loaded (e.g. a Cosmic Charge) to make room.
      if (this.banked) return false;
      this.banked = { id: this.loaded, free: this.loadedFree };
    }
    this.loaded = id;
    this.loadedFree = false;
    Sound.powerup();
    Haptics.buzz(15);
    this.burst(this.shooterX, this.shooterY, '#ffffff', 16, 160);
    this.emitHud();
    return true;
  }

  // Return a banked inventory powerup to the bag (it was never charged).
  unbankPowerup() {
    if (!this.banked || this.banked.free || this.phase !== 'aim') return null;
    const id = this.banked.id;
    this.banked = null;
    this.emitHud();
    return id;
  }

  unloadPowerup() {
    this.aim.trace = null;
    if (!this.loaded || this.loadedFree || this.phase !== 'aim') return null;
    const id = this.loaded;
    this.loaded = null;
    this.emitHud();
    return id;
  }

  // ---------- Firing & flight ----------
  fire() {
    if (!this.loaded && this.shots <= 0) return;
    const kind = this.loaded || this.current.kind;
    const res = this.board.trace(this.shooterX, this.shooterY, this.aim.angle, this.offsetY(), this.traceOpts(kind));
    if (kind !== 'comet' && !res.cell) return;
    let total = 0;
    for (let i = 1; i < res.points.length; i++) total += Math.hypot(res.points[i].x - res.points[i - 1].x, res.points[i].y - res.points[i - 1].y);
    this.proj = {
      points: res.points, total, dist: 0, seg: 1,
      x: this.shooterX, y: this.shooterY, kind, color: this.current.color, cursed: !this.loaded && !!this.current.cursed,
      cell: res.cell, hits: res.hits || [], trail: [], slips: res.slips || [], mirrors: res.mirrors || [], burnout: !!res.burnout,
    };
    this.advanced = !this.loaded;
    this.stepBack = false;
    if (this.loaded) {
      if (!this.loadedFree) { this.hooks.onPowerupUsed(this.loaded); this.powerupsUsed++; }
      this.loaded = null;
      this.loadedFree = false;
    } else {
      this.current = this.next;
      this.next = this.makeShot();
      this.shots--;
      this.castsSpent++;
    }
    this.usedShot = true;
    this.shotsFired++;
    this.hint = null;
    this.idleT = 0;
    if (this.foresight > 0) this.foresight--;
    this.phase = 'fly';
    if (kind === 'comet') { Sound.comet(); this.shake = 6; } else Sound.shoot();
    Haptics.buzz(6);
    this.emitHud();
  }

  // A comet pierces orbs and bounces off one wall; at the next it burns out.
  traceOpts(kind) {
    return kind === 'comet' ? { pierce: true, walls: COMET_BOUNCES } : {};
  }

  updateFlight(dt) {
    const p = this.proj;
    p.dist += SHOT_SPEED * (p.kind === 'comet' ? 0.75 : 1) * dt;
    // Walk the polyline to find the current position.
    let d = p.dist, i = 1;
    while (i < p.points.length) {
      const a = p.points[i - 1], b = p.points[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (d <= len) { p.x = a.x + (b.x - a.x) * (d / (len || 1)); p.y = a.y + (b.y - a.y) * (d / (len || 1)); break; }
      d -= len;
      i++;
    }
    if (i !== p.seg && i < p.points.length) { Sound.bounce(); p.seg = i; }
    while (p.mirrors.length && Math.hypot(p.mirrors[0].x - p.x, p.mirrors[0].y - p.y) < GRID.R) {
      const m = p.mirrors.shift();
      const o = this.board.get(m.cell[0], m.cell[1]);
      if (o) { o.vx += (m.x - this.board.x(m.cell[0], m.cell[1])) * -4; o.flash = 1; }
      this.burst(m.x, m.y, '#e8f4ff', 10, 200);
      Sound.tone({ freq: 1400, slide: 1.4, dur: 0.12, vol: 0.08, type: 'triangle' });
    }
    while (p.slips.length && Math.hypot(p.slips[0].x - p.x, p.slips[0].y - p.y) < GRID.R) {
      const sl = p.slips.shift();
      p.slipped = (p.slipped || 0) + 1;
      this.burst(sl.x, sl.y, '#ffffff', 14, 180);
      this.parts.push({ type: 'ring', x: sl.x, y: sl.y, r0: 4, r1: GRID.D * 1.3, life: 0.35, max: 0.35, color: '#9ff3ff', width: 3 });
      Sound.chime(5);
    }
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 14) p.trail.shift();
    if (p.kind === 'comet') {
      const off = this.offsetY();
      const due = p.hits.filter(([r, c]) => this.board.get(r, c) && Math.hypot(this.board.x(r, c) - p.x, this.board.y(r) + off - p.y) < GRID.D * 1.1);
      if (due.length) { this.tipCauldrons(due); p.cometPopped = (p.cometPopped || 0) + this.popCells(due, 0, true); }
      // Embers, shed behind it.
      const prev = p.trail[p.trail.length - 3] || p.trail[0];
      const back = Math.atan2(prev.y - p.y, prev.x - p.x) + (Math.random() - 0.5) * 0.9, v = 40 + Math.random() * 90;
      if (Math.random() < 0.9) this.parts.push({ type: 'spark', x: p.x + Math.cos(back) * GRID.R, y: p.y + Math.sin(back) * GRID.R, vx: Math.cos(back) * v, vy: Math.sin(back) * v, life: 0.55, max: 0.55, color: Math.random() < 0.5 ? this.theme.ui.foil : '#ff7a3c', size: 2 + Math.random() * 2.5 });
    }
    if (p.dist >= p.total) { p.x = p.points[p.points.length - 1].x; p.y = p.points[p.points.length - 1].y; this.land(); }
  }

  // ---------- Landing & resolution ----------
  land() {
    this.aim.trace = null;
    const p = this.proj;
    this.proj = null;
    if (this.advanced) this.swapAnim = 1; // the next orb moves up
    const board = this.board, off = this.offsetY();
    let popped = [];
    let originX = p.x, originY = p.y;
    const before = { freed: this.freed };
    let contact = null;
    let poppedCount = 0;

    p.slipped = (p.slipped || 0) + p.slips.length; // any not yet reached
    if (p.kind === 'comet') {
      popped = p.hits;
      const left = p.hits.filter(([r, c]) => board.get(r, c));
      this.tipCauldrons(left);
      poppedCount = this.popCells(left, 0, true) + (p.cometPopped || 0);
      if (p.burnout) {
        // Out of bounces: it burns out against the wall.
        this.burst(p.x, p.y, '#ffd34d', 22, 260);
        this.parts.push({ type: 'ring', x: p.x, y: p.y, r0: 6, r1: GRID.D * 1.4, life: 0.35, max: 0.35, color: '#ffb347', width: 4 });
        Sound.tone({ freq: 420, slide: 0.4, dur: 0.3, vol: 0.09, type: 'triangle' });
      }
    } else if (p.kind === 'bomb') {
      const [r, c] = p.cell;
      originX = board.x(r, c); originY = board.y(r) + off;
      popped = board.cells().filter(([rr, cc]) => Math.hypot(board.x(rr, cc) - originX, board.y(rr) + off - originY) <= GRID.D * 2.25).map(([rr, cc]) => [rr, cc]);
      Sound.boom();
      Haptics.buzz([30, 20, 40]);
      this.slowmo = 0.14;
      this.shake = 16;
      this.parts.push({ type: 'ring', x: originX, y: originY, r0: 10, r1: GRID.D * 3.2, life: 0.5, max: 0.5, color: '#fff3c0', width: 10 });
      this.parts.push({ type: 'flash', life: 0.25, max: 0.25, color: '#fff6d8' });
      this.burst(originX, originY, '#ffe9a0', 40, 420);
      this.tipCauldrons(popped);
      poppedCount = this.popCells(popped, 0, true, originX, originY);
    } else {
      const [r, c] = p.cell;
      // A cursed orb lands as a hex orb (unless it pops).
      const orb = this.prepOrb({ color: p.color, kind: p.kind === 'prism' ? 'prism' : 'n', ...(p.cursed ? { hex: true } : {}) });
      orb.s = 1.25;
      board.set(r, c, orb);
      originX = board.x(r, c); originY = board.y(r) + off;
      this.impact(originX, originY, p.x, p.y);
      // Crystal shells beside the landing spot crack (and may shatter).
      contact = board.contact(p.cell);
      for (const [cr, cc] of contact.cracked.concat(contact.shattered)) {
        const x = board.x(cr, cc), y = board.y(cr) + off, o = board.get(cr, cc);
        const gone = !o.crystal;
        // The first hit knocks the frosted frame off; the last shatters the shell.
        this.parts.push(gone
          ? { type: 'fx', fx: 'drawCrystalShatter', x, y, life: 0.75, max: 0.75 }
          : { type: 'fx', fx: 'drawCrystalCrack', x, y, life: 0.45, max: 0.45 });
        this.burst(x, y, '#dff6ff', gone ? 16 : 6, gone ? 240 : 120);
        if (gone) o.s = 1.15;
        Sound.tone({ freq: gone ? 2200 : 1700, slide: 0.7, dur: 0.1, vol: 0.07, type: 'square' });
      }
      if (p.kind === 'prism') {
        const colors = [...new Set(board.neighbors(r, c).map(([a, b]) => board.get(a, b)).filter(o => o && o.color >= 0).map(o => o.color))];
        const union = new Map();
        const counts = new Map();
        for (const k of colors) {
          orb.color = k;
          const g = board.group(r, c);
          counts.set(k, g.length);
          if (g.length >= 3) for (const cell of g) union.set(cell[0] * 64 + cell[1], cell);
        }
        if (union.size) {
          popped = [...union.values()];
        } else {
          // Nothing to match: settle into the most common neighbouring colour.
          orb.color = colors.length ? colors.reduce((a, b) => ((counts.get(b) || 0) > (counts.get(a) || 0) ? b : a)) : U.pick(Math.random, this.level.palette);
          orb.kind = 'n';
        }
        this.burst(originX, originY, '#ffffff', 24, 300);
      } else {
        const g = board.group(r, c);
        if (g.length >= 3) popped = g;
      }
      if (popped.length) poppedCount = this.popCells(popped, 0, false, originX, originY);
      else Sound.land();
    }

    // Pops break thorns, lift veils, wither nightshade and fill cauldrons beside them.
    if (popped.length) {
      const re = board.reactAround(popped);
      const fx = (cells, color) => {
        for (const [r, c] of cells) {
          const x = board.x(r, c), y = board.y(r) + off;
          this.burst(x, y, color, 10, 160);
          this.parts.push({ type: 'ring', x, y, r0: GRID.R * 0.8, r1: GRID.R * 1.8, life: 0.35, max: 0.35, color, width: 3 });
          const o = board.get(r, c);
          if (o) o.s = 1.2;
        }
      };
      // Thorns break off in pieces, in a ring of foil.
      for (const [r, c] of re.unlocked) {
        const x = board.x(r, c), y = board.y(r) + off, o = board.get(r, c);
        this.burst(x, y, '#b7f08a', 10, 160);
        this.parts.push({ type: 'fx', fx: 'drawThornBreak', key: this.thornKey(o || {}), x, y, life: 0.66, max: 0.66 });
        if (o) o.s = 1.2;
      }
      // A lifting veil's smoke settles into the orb's colour as the orb shows through.
      fx(re.unveiled, '#e6dcff');
      for (const [r, c] of re.unveiled) { const o = board.get(r, c); if (o) o.unveiled = this.t; }
      if (re.withered.length) {
        fx(re.withered, '#c58cff');
        poppedCount += this.popCells(re.withered, 0.1, true);
        this.floatText(originX, originY - 62, 'Nightshade withers!', '#d9b8ff', 15);
      }
      if (re.overflow.length) {
        fx(re.overflow, '#7dffb0');
        for (const [r, c] of re.overflow) this.boilOver(board.x(r, c), board.y(r) + off);
        poppedCount += this.popCells(re.overflow, 0.1, true);
        for (const [r, c] of re.overflow) this.spillCauldron(board.x(r, c), board.y(r) + off);
      }
    }

    // Anything no longer hanging from the ceiling falls.
    const floating = board.floating();
    this.tipCauldrons(floating);
    const droppedCount = this.dropCells(floating, poppedCount ? 0.12 + Math.min(poppedCount, 12) * POP_STAGGER : 0.05);
    board.trim();

    // A cursed orb that stayed: a new hex orb in the sky.
    if (p.cursed && p.cell && board.get(...p.cell)?.hex) {
      this.burst(originX, originY, '#b45cff', 14, 160);
      this.floatText(originX, originY - 30, 'A new hex orb!', '#d38cff', 15);
    }
    // Touched a hex orb without popping anything: the next orb is cursed.
    if (contact && contact.hexed && !poppedCount) this.curse();

    const cleared = poppedCount + droppedCount;
    // The combo (Scoring.step): up a step for a cast that clears something, down
    // one for a miss, gone after a second miss in a row; a skill shot holds it.
    // A Comet or Moon Bomb clears its orbs as drops, at ×2 or the combo.
    const power = p.kind === 'comet' || p.kind === 'bomb';
    const skill = p.slipped && !power ? p.slipped : 0;
    const comboWas = this.combo;
    const next = Scoring.step({ combo: this.combo, slipped: this.comboSlip }, cleared > 0, skill > 0);
    this.combo = next.combo;
    this.comboSlip = next.slipped;
    if (cleared > 0) { this.chain = comboWas ? this.chain + 1 : 1; if (this.combo >= 2) this.comboAnim = 1; }
    if (!this.combo) this.chain = 0;
    if (comboWas >= 2 && !this.combo) {
      this.floatText(this.shooterX + 102, this.H - 96, 'Combo lost', '#bdb6cf', 14);
      Sound.tone({ freq: 520, slide: 0.5, dur: 0.25, vol: 0.08, type: 'triangle' });
    } else if (comboWas >= 2 && this.comboSlip) {
      this.floatText(this.shooterX + 102, this.H - 96, 'Slipping! Miss again and it’s gone', '#ffb38a', 13);
      Sound.tone({ freq: 620, slide: 0.8, dur: 0.18, vol: 0.06, type: 'triangle' });
    }
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.bestChain = Math.max(this.bestChain, this.chain);
    const freedNow = this.freed - before.freed;
    const pay = Scoring.pay({ popped: poppedCount, dropped: droppedCount, combo: this.combo, power, skill, spirits: freedNow });
    // The whole cast's points show where it landed; each dropped orb shows its
    // own as it lands on the floor, and reaches the score then.
    const dropEach = droppedCount ? pay.dropEach : 0;
    for (const f of droppedCount ? this.falls.slice(-droppedCount) : []) f.pts = dropEach;
    this.pendingPts += dropEach * droppedCount;
    const pts = pay.total;
    this.popped += poppedCount;
    this.dropped += droppedCount;
    this.maxDrop = Math.max(this.maxDrop, droppedCount);
    // The cast's floats stack upwards from where it landed: one at the
    // ceiling stands them lower, so the top line clears the edge.
    const floatY = Math.max(originY, skill ? 104 : 72);
    if (pts > 0) {
      this.score += pts;
      this.floatText(originX, floatY - 10, `+${U.fmtNum(pts)}`, '#ffffff', 18 + Math.min(16, cleared));
      const why = power ? [`×${pay.mult} ${POWERUPS[p.kind].name}`]
        : [this.combo >= 2 ? `×${this.combo} combo` : '', skill ? `×${Scoring.SKILL} skill shot` : ''].filter(Boolean);
      if (why.length && cleared) this.floatText(originX, floatY - 38, why.join(' · '), this.theme.ui.accent, 16);
    }

    const tier = cleared >= 25 ? 3 : cleared >= 16 ? 2 : cleared >= 10 ? 1 : cleared >= 6 ? 0 : -1;
    if (skill) {
      this.skillShots++;
      this.showBanner(skill > 2 ? 'Triple skill shot!' : skill > 1 ? 'Double skill shot!' : 'Skill shot!', Math.max(1, tier), '#9ff3ff');
      this.floatText(originX, floatY - 62, `+${skill * Scoring.SKILL_BONUS} threaded!`, '#9ff3ff', 16);
      Sound.praise();
      Haptics.buzz([15, 30, 15]);
    } else if (tier >= 0) {
      if (tier >= 1) this.slowmo = 0.06 + tier * 0.035;
      this.showBanner(this.theme.praise[tier], tier);
      Sky.excitement = 0.4 + tier * 0.25;
      Sound.praise();
      Haptics.buzz(20 + tier * 15);
      this.shake = Math.max(this.shake, 4 + tier * 3);
    }

    // The Cosmic Meter fills with every orb cleared; when full, a free powerup.
    const charges = ['bomb', 'prism', 'comet', 'prism', 'bomb'].filter(id => this.open.includes(id));
    if (cleared > 0 && !this.loaded && this.meterOn && charges.length) {
      this.meter += cleared / CONFIG.METER_GOAL;
      if (this.meter >= 1) {
        this.meter = 0;
        this.loadFree(U.pick(Math.random, charges));
        this.showBanner('Cosmic Charge!', 1, '#9ff3ff');
        Sound.powerup();
        this.burst(this.shooterX, this.shooterY, '#9ff3ff', 30, 260);
      }
    }

    // End of the cast: hourglasses tick, nightshade spreads, shifting orbs
    // recolour and wandering orbs hop.
    const inPlay = this.presentColors(), was = new Map();
    board.eachCell((r, c, o) => { if (o.shift) was.set(o, o.color); });
    const eoc = board.endOfCast(Math.random, this.level.palette.filter(k => inPlay.has(k)));
    if (eoc.shifted) board.eachCell((r, c, o) => { if (was.has(o)) { o.was = was.get(o); o.shiftT = this.t; } });
    board.eachCell((r, c, o) => { if (o.timer > 0) o.tickT = this.t; });
    for (const [r, c] of eoc.petrified) {
      const x = board.x(r, c), y = board.y(r) + off;
      this.burst(x, y, '#bdb6cf', 14, 160);
      this.floatText(x, y - 20, 'Too late…', '#bdb6cf', 14);
      Sound.tone({ freq: 160, slide: 0.6, dur: 0.4, vol: 0.18, type: 'triangle' });
    }
    for (const [r, c] of eoc.spread) {
      const x = board.x(r, c), y = board.y(r) + off;
      const o = board.get(r, c);
      o.s = 0.5;
      this.burst(x, y, '#9a5cff', 16, 140);
      this.floatText(x, y - 20, 'Nightshade spreads!', '#c58cff', 14);
      Sound.tone({ freq: 140, slide: 1.3, dur: 0.35, vol: 0.16, type: 'sawtooth' });
    }
    // Walled in, nightshade flowers; still walled in, the flower blooms and
    // its seeds drift to an orb anywhere in the sky.
    for (const [r, c] of eoc.budded) {
      const x = board.x(r, c), y = board.y(r) + off;
      board.get(r, c).s = 0.6;
      this.burst(x, y, '#e27cff', 12, 120);
      this.floatText(x, y - 24, 'Nightshade flowers…', '#e9b8ff', 14);
      Sound.tone({ freq: 330, slide: 1.4, dur: 0.4, vol: 0.12, type: 'sine' });
    }
    for (const [[fr, fc], [tr, tc]] of eoc.bloomed) {
      const fx = board.x(fr, fc), fy = board.y(fr) + off, tx = board.x(tr, tc), ty = board.y(tr) + off;
      this.burst(fx, fy, '#e27cff', 18, 180);
      for (let i = 0; i < 6; i++) this.parts.push({ type: 'dust', x: fx, y: fy, tx, ty, t: -i * 0.05, life: 1, color: i % 2 ? '#f0a6ff' : '#9a5cff' });
      const o = board.get(tr, tc);
      o.s = 0.3;
      this.burst(tx, ty, '#9a5cff', 16, 140);
      this.floatText(tx, ty - 20, 'Nightshade blooms!', '#e9b8ff', 15);
      Sound.tone({ freq: 220, slide: 0.5, dur: 0.5, vol: 0.16, type: 'sawtooth' });
    }
    for (const [[fr, fc], [tr, tc], trade, mate] of eoc.hops) {
      const o = board.get(tr, tc);
      o.wx += board.x(fr, fc) - board.x(tr, tc);
      o.wy += board.y(fr) - board.y(tr);
      o.vy -= 120;
      if (trade) { // the orb it fluttered past slides into its old place
        // (by reference: a second wanderer may have traded with it since,
        // and the offsets add up to its whole journey)
        mate.wx += board.x(tr, tc) - board.x(fr, fc);
        mate.wy += board.y(tr) - board.y(fr);
      }
      Sound.tone({ freq: 900, slide: 1.5, dur: 0.08, vol: 0.05, type: 'sine' });
    }
    // A wanderer left orbs hanging: they fall, but score nothing (the player
    // didn't drop them), nor earn an hourglass's casts or free the sun.
    if (eoc.loose.length) {
      this.dropCells(eoc.loose, 0.25, true);
      const [r, c] = eoc.loose[0];
      this.floatText(board.x(r, c), board.y(r) + off - 20, 'Shaken loose!', '#d6c8ff', 15);
      board.trim();
    }
    if (eoc.spread.length || eoc.bloomed.length || eoc.petrified.length || eoc.hops.length) this.aim.trace = null;

    // Eclipse: every few casts the sky goes dark until the sun orb is freed.
    if (this.level.eclipseEvery) {
      if (this.eclipse && !board.count(o => o.sun)) {
        // Freed by the player ends it; lost to stone or nightshade, or shaken
        // loose by a wanderer, moves it.
        if (this.sunFreed) this.endEclipse(); else if (!this.placeSun()) this.endEclipse();
      }
      else if (!this.eclipse && ++this.sinceEclipse >= this.level.eclipseEvery && !this.objectiveMet()) this.startEclipse();
    }

    // The veil descends.
    this.sinceDescend++;
    if (this.level.descendEvery && this.sinceDescend >= this.level.descendEvery && !this.objectiveMet()) {
      this.sinceDescend = 0;
      this.descend();
    }

    this.phase = 'settle';
    this.settleT = 0;
    this.emitHud();
  }

  // Pop a list of cells with a staggered chain reaction. Returns how many popped.
  popCells(cells, baseDelay = 0, force = false, ox, oy) {
    const board = this.board, off = this.offsetY();
    if (ox !== undefined) cells = cells.slice().sort((a, b) => Math.hypot(board.x(a[0], a[1]) - ox, board.y(a[0]) - oy + off) - Math.hypot(board.x(b[0], b[1]) - ox, board.y(b[0]) - oy + off));
    let n = 0;
    cells.forEach(([r, c], i) => {
      const o = board.get(r, c);
      if (!o) return;
      if (!force && (o.kind === 'stone' || o.kind === 'spirit')) return;
      board.set(r, c, null);
      n++;
      if (o.kind === 'spirit') this.freeSpirit(board.x(r, c), board.y(r) + off);
      if (o.kind === 'star') this.collectStar(board.x(r, c), board.y(r) + off);
      this.orbLeaves(o, board.x(r, c), board.y(r) + off);
      this.pops.push({ o, x: board.x(r, c), y: board.y(r) + off, delay: baseDelay + i * POP_STAGGER, t: 0, i, started: false });
    });
    return n;
  }

  // shaken: knocked loose by a wanderer, not by the player (see orbLeaves).
  dropCells(cells, baseDelay, shaken = false) {
    const board = this.board, off = this.offsetY();
    let n = 0;
    for (const [r, c] of cells) {
      const o = board.get(r, c);
      if (!o) continue;
      board.set(r, c, null);
      n++;
      const x = board.x(r, c), y = board.y(r) + off;
      if (o.kind === 'spirit') this.freeSpirit(x, y, baseDelay + 0.2);
      if (o.kind === 'star') this.collectStar(x, y);
      this.orbLeaves(o, x, y, shaken);
      this.falls.push({ o, x, y, vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 120, rot: 0, vr: (Math.random() - 0.5) * 8, delay: baseDelay + Math.random() * 0.08, bounced: false, life: 1 });
    }
    if (n) for (let i = 0; i < Math.min(n, 10); i++) Sound.drop(i);
    if (n >= 8) this.shake = Math.max(this.shake, 6);
    return n;
  }

  freeSpirit(x, y, delay = 0) {
    this.freed++;
    this.parts.push({ type: 'ghost', x, y, vy: -140, life: 1.6, max: 1.6, delay, ph: Math.random() * 6 });
    setTimeout(() => { if (this.active) { Sound.spirit(); Haptics.buzz(25); } }, delay * 1000);
    this.floatText(x, y - 20, 'Freed!', '#ffffff', 18);
  }

  collectStar(x, y) {
    this.stardust += 3;
    this.goldens++;
    for (let i = 0; i < 6; i++) {
      this.parts.push({ type: 'dust', x, y, tx: this.W - 40, ty: -10, t: -i * 0.06, life: 1, color: '#ffe066' });
    }
    Sound.coin();
    this.floatText(x, y - 24, '+3 ✨', '#ffe066', 16);
  }

  descend() {
    this.aim.trace = null;
    const rng = Math.random;
    const palette = [...this.presentColors()];
    const colors = palette.length ? palette : this.level.palette;
    let prev = null;
    this.board.pushRowTop(() => {
      const color = prev !== null && rng() < 0.45 ? prev : U.pick(rng, colors);
      prev = color;
      return this.prepOrb({ color, kind: 'n' }, 0.01 + rng() * 0.15);
    });
    this.descendAnim = -GRID.RH;
    this.shake = Math.max(this.shake, 8);
    Sound.descend();
    Haptics.buzz(40);
    this.showBanner('The veil descends…', 0, this.theme.ui.danger);
  }

  // A hex orb was touched without a pop: the orb now in the launcher turns
  // into a random colour (often not the one you wanted), and it is cursed: it
  // keeps its eye as it flies and lands as a new hex orb, unless it pops.
  curse() {
    const colors = [...this.presentColors()];
    const pool = colors.length ? colors : this.level.palette;
    const others = pool.filter(k => k !== this.current.color);
    this.current = { kind: 'n', color: U.pick(Math.random, others.length ? others : pool), cursed: true };
    this.burst(this.shooterX, this.shooterY, '#b45cff', 22, 200);
    this.floatText(this.shooterX, this.shooterY - 56, 'Hexed!', '#d38cff', 18);
    Sound.tone({ freq: 300, slide: 0.5, dur: 0.4, vol: 0.15, type: 'sawtooth' });
    Haptics.buzz(30);
  }

  // A cauldron boils over: drops of green run off it and sparks in the
  // Prism Orb's colours fly up out of it.
  boilOver(x, y) {
    const r = GRID.R * 0.9, mouth = y - r * 0.5;
    for (let i = 0; i < 14; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.4, v = 150 + Math.random() * 170, life = 0.7 + Math.random() * 0.4;
      this.parts.push({ type: 'spark', x: x + (Math.random() - 0.5) * r, y: mouth, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, color: BlockerArt.PRISM[i % BlockerArt.PRISM.length], size: 2.5 + Math.random() * 1.5 });
    }
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      this.parts.push({ type: 'drip', x: x + side * r * (0.4 + Math.random() * 0.45), y: mouth + r * 0.15, vx: side * (10 + Math.random() * 30), vy: 10 + Math.random() * 40, life: 0.6, max: 0.6, color: BlockerArt.BREW, size: 2 + Math.random() * 1.2 });
    }
  }

  // A cauldron boiled over (or tipped over): a free Prism Orb, loaded or
  // banked. With both full, the brew turns to stardust instead.
  spillCauldron(x, y, tipped = false) {
    let where = null;
    if (!this.loaded) { this.loadFree('prism'); where = 'launcher'; }
    else if (!this.banked) { this.banked = { id: 'prism', free: true }; where = 'bank'; }
    const what = tipped ? 'The cauldron tips over' : 'The cauldron overflows';
    if (where) {
      this.showBanner(`${what}!`, 1, '#7dffb0');
      this.burst(where === 'launcher' ? this.shooterX : this.nextX, where === 'launcher' ? this.shooterY : this.nextY, '#7dffb0', 24, 220);
      Sound.powerup();
      return;
    }
    this.stardust += CAULDRON_DUST;
    this.showBanner(`${what}! +${CAULDRON_DUST} ✨`, 1, '#7dffb0');
    this.floatText(x, y - 24, 'Hands full: stardust instead', '#ffe066', 14);
    for (let i = 0; i < 8; i++) this.parts.push({ type: 'dust', x, y, tx: this.W - 40, ty: -10, t: -i * 0.06, life: 1, color: '#ffe066' });
    Sound.coin();
  }

  // Cauldrons with brew in them that are blasted or fall tip over, and pay out.
  tipCauldrons(cells) {
    const off = this.offsetY();
    for (const [r, c] of this.board.brewing(cells)) {
      const x = this.board.x(r, c), y = this.board.y(r) + off;
      this.burst(x, y, '#7dffb0', 16, 200);
      this.spillCauldron(x, y, true);
    }
  }

  // Put the sun on a plain orb near the bottom, so it can be reached and its
  // colour read in the dark (not veiled, thorned, shelled or on a timer).
  placeSun() {
    const off = this.offsetY();
    const pool = this.board.cells().filter(([r, , o]) => o.kind === 'n' && o.color >= 0 && !o.lock && !o.crystal && !o.veil && !o.timer && this.board.y(r) + off > GRID.R);
    if (!pool.length) return false;
    const low = Math.max(...pool.map(([r]) => r));
    U.pick(Math.random, pool.filter(([r]) => r >= low - 3))[2].sun = true;
    return true;
  }

  startEclipse() {
    if (!this.placeSun()) return;
    this.eclipse = true;
    this.sunFreed = false;
    this.sinceEclipse = 0;
    this.showBanner('Eclipse!', 1, '#ffb347');
    Sound.descend();
    Haptics.buzz(40);
  }

  endEclipse() {
    this.eclipse = false;
    this.sinceEclipse = 0;
    this.board.eachCell((r, c, o) => { o.sun = false; });
    this.showBanner('The sun returns!', 1, '#ffd34d');
    Sky.excitement = 0.8;
    Sound.praise();
  }

  // An orb is leaving the board (popped or dropped): hourglass and sun rewards.
  // An orb leaves the sky. One the player brought down pays an hourglass's
  // casts and frees the sun; one a wanderer shook loose (shaken) does
  // neither: the eclipse check then moves the sun, as when it is lost.
  orbLeaves(o, x, y, shaken = false) {
    if (o.veil) o.veil = false; // show its true colour as it goes
    if (shaken) { o.timer = 0; o.sun = false; }
    if (o.timer > 0 && !this.won) {
      o.timer = 0;
      this.shots += HOURGLASS_BONUS;
      this.floatText(x, y - 30, `+${HOURGLASS_BONUS} casts ⏳`, '#ffe9a0', 18);
      Sound.coin();
    }
    if (o.sun) { o.sun = false; this.sunFreed = true; } // the end-of-cast eclipse check sees it
    if (o.token) { const v = o.token; o.token = 0; this.collectToken(x, y, v); }
  }

  collectToken(x, y, v = 1) {
    const t = this.token;
    if (!t) return;
    const great = v > this.tokenMult;
    this.tokens += v;
    for (let i = 0; i < (great ? 12 : 5); i++) this.parts.push({ type: 'dust', x, y, tx: this.W * 0.3, ty: -10, t: -i * 0.05, life: 1, color: i % 2 && great ? '#fff6c8' : t.color });
    this.parts.push({ type: 'ring', x, y, r0: GRID.R * 0.6, r1: GRID.R * (great ? 4 : 2.4), life: great ? 0.6 : 0.4, max: great ? 0.6 : 0.4, color: t.color, width: great ? 6 : 4 });
    this.floatText(x, y - 26, `+${v} ${t.glyph}`, t.color, great ? 24 : 17);
    if (great) { Sound.starEarned(3); Haptics.buzz(30); } else Sound.chime(this.tokens);
    this.emitHud();
  }

  // Jiggle orbs near an impact.
  impact(x, y, fromX, fromY) {
    const off = this.offsetY();
    const dirX = x - fromX, dirY = y - fromY;
    for (const [r, c, o] of this.board.cells()) {
      const ox = this.board.x(r, c), oy = this.board.y(r) + off;
      const d = Math.hypot(ox - x, oy - y);
      if (d === 0 || d > GRID.D * 2.6) continue;
      const k = (1 - d / (GRID.D * 2.6)) * 220;
      o.vx += ((ox - x) / d) * k + dirX * 0.4;
      o.vy += ((oy - y) / d) * k + dirY * 0.4;
    }
  }

  objectiveMet() {
    if (this.level.objective === 'rescue') return this.board.count(o => o.kind === 'spirit') === 0;
    return this.board.isEmpty();
  }

  dangerReached() {
    if (this.level.layout === 'reveal') return false;
    const low = this.board.lowestRow();
    return low >= 0 && this.board.y(low) + this.offsetY() + GRID.R > this.dangerY;
  }

  // 0 while the lowest orbs are three rows or more above the danger line, 1 on it.
  dangerCloseness(off) {
    if (this.level.layout === 'reveal') return 0;
    const low = this.board.lowestRow();
    return low >= 0 ? U.clamp(1 - (this.dangerY - (this.board.y(low) + off + GRID.R)) / (GRID.RH * 3), 0, 1) : 0;
  }

  // ---------- End of level ----------
  checkEnd() {
    this.aim.trace = null;
    this.hint = null;
    this.idleT = 0;
    if (this.objectiveMet()) return this.win();
    if (this.dangerReached()) return this.lose('danger');
    if (this.shots <= 0 && !this.loaded && this.banked) {
      // Out of casts: the banked powerup is the last one.
      this.loaded = this.banked.id;
      this.loadedFree = this.banked.free;
      this.banked = null;
    }
    if (this.shots <= 0 && !this.loaded) return this.lose('shots');
    this.refreshShotColors();
    this.phase = 'aim';
    // The sky is a row from the line: a heartbeat, every cast it stays there.
    const close = this.dangerCloseness(this.offsetY()) >= 0.6;
    if (close) { Sound.heartbeat(); if (!this.warnedDanger) Haptics.buzz([20, 120, 20]); }
    this.warnedDanger = close;
    if (this.level.objective === 'rescue' && this.spiritsTotal - this.freed === 1 && !this.saidOneLeft) {
      this.saidOneLeft = true;
      this.showBanner('One left!', 1, '#ffffff');
      Sound.chime(3);
    } else if (this.shots === 1 && !this.saidLastCast) {
      this.saidLastCast = true;
      this.showBanner('Last cast!', 1, this.theme.ui.danger);
      Sound.descend();
    }
    this.emitHud();
  }

  win() {
    this.won = true;
    this.phase = 'frenzy';
    this.frenzyT = 0;
    this.frenzyFast = false;
    this.frenzyShots = this.shots;
    this.frenzyCounted = false;
    this.frenzyFired = 0;
    // The casts to spare fire off as orbs: the two in hand first, then the
    // sky's colours. The launcher holds the next one until it goes.
    this.frenzyColors = [this.current.color, this.next.color].filter(k => k >= 0);
    this.frenzyHeld = this.cashesIn() && this.castsToSpare() > 0 ? this.frenzyOrb() : null;
    Sound.win();
    Haptics.buzz([20, 40, 20, 40, 60]);
    Sky.excitement = 1.5;
    this.showBanner(this.level.cheer || (this.level.objective === 'rescue' ? 'All familiars freed!' : 'Sky cleared!'), 2, this.theme.ui.accent);
    // Rescue levels: whatever is left tumbles down for bonus points.
    if (!this.board.isEmpty()) {
      const rest = this.board.cells().map(([r, c]) => [r, c]);
      const n = this.dropCells(rest, 0.4);
      this.score += n * 10;
      this.board.trim();
    }
    this.emitHud();
  }

  // Casts that pay at the win: the ones in hand, less any bought to keep going.
  castsToSpare() { return Math.max(0, this.shots - this.bought); }

  // Practice skies cash in nothing (a tutorial sky may: cashIn).
  cashesIn() { return !this.level.practice || !!this.level.cashIn; }

  // The next cast to spare, as a plain orb.
  frenzyOrb() {
    const pal = this.level.palette?.length ? this.level.palette : [0];
    return { kind: 'n', color: this.frenzyColors.length ? this.frenzyColors.shift() : U.pick(Math.random, pal), at: this.t };
  }

  updateFrenzy(dt) {
    this.frenzyT += dt;
    // Unhurried for the first few, so each one reads as a cast; a tap hurries them.
    const interval = () => (this.frenzyFast ? 0.02 : Math.max(0.07, 0.26 - this.frenzyFired * 0.03));
    const cashIn = this.cashesIn();
    if (cashIn && this.frenzyT > 1.0 && this.shots > 0) {
      if (!this.frenzyCounted) {
        // Casts to spare: each one fires off for its points. Bought ones go quietly.
        this.frenzyCounted = true;
        this.shots = this.castsToSpare();
        this.frenzyPaid = this.shots;
        if (!this.shots) this.frenzyHeld = null;
        this.emitHud();
      }
      this.frenzyAcc = (this.frenzyAcc || 0) + dt;
      while (this.frenzyAcc >= interval() && this.shots > 0) {
        this.frenzyAcc -= interval();
        this.shots--;
        this.frenzyFired++;
        this.score += Scoring.CAST_LEFT;
        // It flies from the launcher into the empty sky and bursts there for its points.
        const tx = 40 + Math.random() * (this.W - 80), ty = 60 + Math.random() * (this.H * 0.5);
        const o = this.frenzyHeld || this.frenzyOrb();
        this.parts.push({ type: 'shoot', o, x: this.shooterX, y: this.shooterY, tx, ty, t: 0, life: 0.5 });
        this.frenzyHeld = this.shots > 0 ? this.frenzyOrb() : null;
        Sound.chime(this.frenzyPaid - this.shots);
        this.emitHud();
      }
    }
    if ((this.shots <= 0 || !cashIn) && this.frenzyT > 1.6 && this.falls.length === 0 && !this.parts.some(p => p.type === 'shoot')) {
      this.phase = 'over';
      const ss = this.level.starScores;
      const stars = this.score >= ss[2] ? 3 : this.score >= ss[1] ? 2 : 1;
      setTimeout(() => this.hooks.onEnd({
        won: true, score: this.score, stars, stardust: this.stardust, freed: this.freed,
        popped: this.popped, dropped: this.dropped, bestCombo: this.bestCombo, skillShots: this.skillShots, ...this.statsSnapshot(),
      }), 350);
    }
  }

  lose(reason) {
    this.phase = 'over';
    Sound.lose();
    Haptics.buzz(80);
    this.lostT = 0.001;
    setTimeout(() => this.hooks.onEnd({ won: false, reason, score: this.score, continues: this.continues, ...this.statsSnapshot() }), 700);
  }

  statsSnapshot() {
    return {
      popped: this.popped, dropped: this.dropped, freed: this.freed, bestCombo: this.bestCombo, bestChain: this.bestChain, skillShots: this.skillShots,
      maxDrop: this.maxDrop, goldens: this.goldens, powerupsUsed: this.powerupsUsed,
      spiritsLeft: this.spiritsTotal - this.freed, spiritsTotal: this.spiritsTotal,
      orbsLeft: this.board.count(), orbsTotal: this.orbsTotal, tokens: this.tokens,
      // For the level records (js/race.js): a win's leftover casts are counted
      // before the celebration spends them.
      castsAllowed: this.shotsTotal, castsSpent: this.castsSpent, castsLeft: this.won ? this.frenzyShots : this.shots,
      continues: this.continues,
      playSecs: Math.round(this.playT),
    };
  }

  // Called by the UI after the player spends stardust to keep going.
  continueGame(reason) {
    this.aim.trace = null;
    this.paused = false;
    this.continues++;
    this.lostT = 0;
    if (reason === 'danger') {
      const low = this.board.lowestRow();
      const cells = this.board.cells().filter(([r]) => r >= low - 3).map(([r, c]) => [r, c]);
      this.dropCells(cells, 0);
      this.dropCells(this.board.floating(), 0.1);
      this.board.trim();
      this.shots += 3;
      this.bought += 3;
    } else {
      this.shots += CONFIG.EXTRA_SHOTS;
      this.bought += CONFIG.EXTRA_SHOTS;
    }
    this.showBanner(`+${reason === 'danger' ? 3 : CONFIG.EXTRA_SHOTS} casts`, 1, this.theme.ui.accent);
    Sound.powerup();
    this.refreshShotColors();
    this.phase = 'aim';
    this.emitHud();
  }

  // ---------- Hints ----------
  // After a pause, suggest a good shot (using the same evaluation as the bot).
  findHint() {
    const off = this.offsetY();
    // The skill-shot lesson: the hint is the line through the gap.
    if (this.level.skillAssist && !this.loaded) {
      this.threadAim(0);
      if (this.threads.length) {
        const angle = this.threads[0];
        this.hint = { value: 1, angle, trace: this.board.trace(this.shooterX, this.shooterY, angle, off), t0: this.t };
        return;
      }
    }
    let best = null;
    const color = this.loaded ? null : this.current.color;
    for (let i = 0; i < 48; i++) {
      const a = 0.16 + (Math.PI - 0.32) * (i / 47);
      const tr = this.board.trace(this.shooterX, this.shooterY, a, off);
      if (!tr.cell) continue;
      let value = 0;
      if (color !== null) {
        const r = Solver.evaluate(this.board, tr.cell, color);
        value = Solver.moveValue(r);
      }
      // Prefer the straighter of equally good shots.
      value -= (tr.points.length - 2) * 0.05;
      if (!best || value > best.value) best = { value, angle: a, trace: tr };
    }
    this.hint = best && best.value > 0.5 ? { ...best, t0: this.t } : { none: true };
  }

  // The point a fraction f of the way along a path of points.
  along(points, f) {
    const seg = [];
    let total = 0;
    for (let i = 1; i < points.length; i++) { const d = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y); seg.push(d); total += d; }
    let left = U.clamp(f, 0, 1) * total;
    for (let i = 0; i < seg.length; i++) {
      if (left <= seg[i] || i === seg.length - 1) {
        const k = seg[i] ? Math.min(1, left / seg[i]) : 0, a = points[i], b = points[i + 1];
        return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, i };
      }
      left -= seg[i];
    }
    return points[0];
  }

  drawHint(off) {
    const h = this.hint;
    if (!this.hints || !h || h.none || this.phase !== 'aim' || this.aim.down) return;
    // Early levels: a hand shows how a cast is made instead.
    if (this.level.n && this.level.n <= 2 && this.shotsFired < 2) { this.drawHowToCast(h, off); return; }
    const g = this.ctx;
    const pulse = 0.35 + 0.35 * Math.sin(this.t * 5);
    g.save();
    g.strokeStyle = '#ffffff';
    g.globalAlpha = pulse;
    g.lineWidth = 3;
    g.setLineDash([2, 10]);
    g.lineCap = 'round';
    g.beginPath();
    h.trace.points.forEach((pt, i) => (i ? g.lineTo(pt.x, pt.y) : g.moveTo(pt.x, pt.y)));
    g.stroke();
    g.setLineDash([]);
    if (h.trace.cell) {
      const [r, c] = h.trace.cell;
      g.globalAlpha = pulse + 0.2;
      g.beginPath();
      g.arc(this.board.x(r, c), this.board.y(r) + off, GRID.R * (1 + 0.1 * Math.sin(this.t * 5)), 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }

  // How to cast, on a loop: a hand presses on the sky along the suggested
  // line, holds while the aim guide draws out, then lets go, and a ghost orb
  // flies the path. (Press, hold, let go: not a swipe.)
  drawHowToCast(h, off) {
    const g = this.ctx, ui = this.theme.ui, pts = h.trace.points;
    const T = 2.8, k = ((this.t - h.t0) % T + T) % T;
    const first = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const d = U.clamp(first * 0.55, 70, 150);
    const tip = { x: pts[0].x + Math.cos(h.angle) * d, y: pts[0].y - Math.sin(h.angle) * d };
    const span = (a, b) => U.clamp((k - a) / (b - a), 0, 1);
    const down = span(0.35, 0.5) - span(1.55, 1.7); // 1 while pressed
    const shown = span(0, 0.3) * (1 - span(2.4, 2.8));
    g.save();
    g.lineCap = 'round';
    // The aim guide, drawing out while the finger is held down.
    const grow = U.easeOutCubic(span(0.5, 1.4));
    if (grow > 0 && k < 2.5) {
      const end = this.along(pts, grow);
      g.globalAlpha = 0.85 * (1 - span(2.2, 2.5));
      g.strokeStyle = '#ffffff';
      g.lineWidth = 3;
      g.setLineDash([2, 10]);
      g.beginPath();
      g.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i <= end.i; i++) g.lineTo(pts[i].x, pts[i].y);
      g.lineTo(end.x, end.y);
      g.stroke();
      g.setLineDash([]);
    }
    // Let go: a ghost orb flies the path to its spot.
    const fly = span(1.7, 2.2);
    if (fly > 0 && fly < 1) {
      const at = this.along(pts, fly * fly * (3 - 2 * fly));
      g.globalAlpha = 0.75;
      g.fillStyle = this.loaded ? '#ffffff' : this.theme.orbs[this.current.color]?.fill || '#ffffff';
      g.beginPath(); g.arc(at.x, at.y, GRID.R * 0.8, 0, Math.PI * 2); g.fill();
    }
    if (h.trace.cell && k > 0.5) {
      const [r, c] = h.trace.cell;
      g.globalAlpha = 0.4 + 0.5 * span(2.15, 2.25) * (1 - span(2.3, 2.6));
      g.strokeStyle = '#ffffff';
      g.lineWidth = 3;
      g.beginPath(); g.arc(this.board.x(r, c), this.board.y(r) + off, GRID.R, 0, Math.PI * 2); g.stroke();
    }
    // The press: a ring spreads from the fingertip, and stays while held.
    const ring = span(0.4, 0.75);
    if (ring > 0 && ring < 1) {
      g.globalAlpha = (1 - ring) * shown;
      g.strokeStyle = ui.foil;
      g.lineWidth = 2.5;
      g.beginPath(); g.arc(tip.x, tip.y, 6 + 18 * U.easeOutCubic(ring), 0, Math.PI * 2); g.stroke();
    }
    if (down > 0) {
      g.globalAlpha = down * 0.55 * shown;
      g.fillStyle = ui.foil;
      g.beginPath(); g.arc(tip.x, tip.y, 7 + Math.sin(this.t * 8), 0, Math.PI * 2); g.fill();
    }
    // The hand: the engraved pointer (js/icons.js), pressing down, then lifting.
    const S = 56 / 24, lift = (1 - down) * 10, scale = 1 + (1 - down) * 0.08;
    const hand = this.handPaths ??= { body: new Path2D(Icons.HAND.body), lines: new Path2D(Icons.HAND.lines) };
    g.globalAlpha = shown;
    g.translate(tip.x + lift * 0.5, tip.y + lift);
    g.scale(S * scale, S * scale);
    g.translate(-Icons.HAND.tip[0], -Icons.HAND.tip[1]);
    g.lineJoin = 'round';
    g.fillStyle = ui.card2;
    g.strokeStyle = ui.foil;
    g.lineWidth = 1.5;
    g.fill(hand.body);
    g.stroke(hand.body);
    g.lineWidth = 1;
    g.stroke(hand.lines);
    g.restore();
    // What to do, beside the hand.
    const say = k > 0.45 && k < 1.6 ? 'Hold to aim…' : k >= 1.6 && k < 2.3 ? 'Let go!' : null;
    if (say) {
      g.save();
      g.globalAlpha = shown;
      g.font = '800 16px Nunito, system-ui, sans-serif';
      g.textAlign = tip.x > this.W / 2 ? 'right' : 'left';
      g.textBaseline = 'middle';
      const tx = tip.x + (tip.x > this.W / 2 ? -38 : 64), ty = tip.y + 34;
      g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = 'rgba(10,6,20,0.85)';
      g.strokeText(say, tx, ty);
      g.fillStyle = '#ffffff';
      g.fillText(say, tx, ty);
      g.restore();
    }
  }

  // ---------- Effects ----------
  burst(x, y, color, n = 12, speed = 200) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      this.parts.push({ type: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.5, max: 1, color, size: 2 + Math.random() * 3 });
    }
  }

  firework(x, y) {
    const cols = this.theme.orbs.map(o => o.fill);
    const col = U.pick(Math.random, cols);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2, sp = 160 + Math.random() * 60;
      this.parts.push({ type: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.9, max: 0.9, color: Math.random() < 0.3 ? '#ffffff' : col, size: 2.5 });
    }
    this.parts.push({ type: 'ring', x, y, r0: 4, r1: 60, life: 0.4, max: 0.4, color: col, width: 3 });
    Sound.tone({ freq: 900 + Math.random() * 600, slide: 0.5, dur: 0.3, vol: 0.04, type: 'sine' });
  }

  floatText(x, y, text, color, size = 18) {
    this.texts.push({ x: U.clamp(x, 50, this.W - 50), y, text, color, size, life: 1.1, max: 1.1 });
  }

  showBanner(text, tier = 0, color) {
    this.banner = { text, tier, color: color || this.theme.ui.accent, t: 0, life: 1.5 };
  }

  emitHud() {
    if (!this.level) return;
    const descendIn = this.level.descendEvery ? this.level.descendEvery - this.sinceDescend : 0;
    this.hooks.hud({
      score: this.score - this.pendingPts, shots: this.shots, shotsTotal: this.shotsTotal,
      objective: this.level.objective,
      spiritsLeft: this.spiritsTotal - this.freed, spiritsTotal: this.spiritsTotal,
      orbsLeft: this.board.count(),
      starScores: this.level.starScores,
      phase: this.phase, meter: this.meter, loaded: this.loaded, loadedFree: this.loadedFree, banked: this.banked ? this.banked.id + (this.banked.free ? '*' : '') : null,
      foresight: this.foresight, descendIn, tokens: this.tokens, tokensTotal: this.tokensTotal,
    });
  }

  // ---------- Frame ----------
  frame(dt) {
    if (!this.active) return;
    if (this.paused) {
      // Nothing moves while paused: draw once and leave the canvas alone, so
      // the blurred pause backdrop isn't recomputed every frame either.
      if (this.drawnPaused) return;
      this.drawnPaused = true;
    } else {
      this.drawnPaused = false;
      // Hit-stop: a big clear holds for a beat so it lands with weight.
      if (this.slowmo > 0) { this.slowmo -= dt; dt *= 0.3; }
      this.update(dt);
    }
    this.draw();
  }

  update(dt) {
    this.t += dt;
    if (this.phase === 'aim' || this.phase === 'fly' || this.phase === 'settle') this.playT += dt;
    const target = this.targetScroll();
    if (this.phase === 'intro') {
      if (!this.introWait) this.introT += dt;
      // Reveal levels: pan from the top of the tower down to the play area.
      if (this.level.layout === 'reveal') {
        const k = U.clamp((this.introT - 0.6) / (this.introLen - 0.8), 0, 1);
        this.scrollY = target * U.easeOutCubic(k);
      }
      if (this.introT >= this.introLen && !this.introHold) { this.scrollY = target; this.phase = 'aim'; this.emitHud(); }
      else if (this.introT >= this.introLen) this.introT = this.introLen; // reveal pan done, waiting for "Got it"
    } else {
      this.scrollY += (target - this.scrollY) * Math.min(1, dt * 9);
      if (Math.abs(target - this.scrollY) < 0.5) this.scrollY = target;
    }

    if (this.phase === 'fly' && this.proj) this.updateFlight(dt);
    if (this.phase === 'aim' && !this.aim.down) {
      this.idleT += dt;
      const wait = this.level.n === 1 && this.shotsFired === 0 ? 0.6 : this.shotsFired < 3 && this.level.n <= 3 ? 4 : 8;
      if (this.hints && this.idleT > wait && !this.hint) this.findHint();
    }
    if (this.phase === 'settle') {
      this.settleT += dt;
      // The board is already resolved, so the player can aim again at once;
      // pops and falls keep animating. Tall skies wait only for the camera.
      if (this.settleT > 0.03 && Math.abs(target - this.scrollY) <= 2) this.checkEnd();
    }
    if (this.phase === 'frenzy') this.updateFrenzy(dt);

    if (this.won) {
      this.fireworkT -= dt;
      if (this.fireworkT <= 0 && this.parts.length < 450) {
        this.fireworkT = 0.22 + Math.random() * 0.35;
        this.firework(30 + Math.random() * (this.W - 60), 60 + Math.random() * this.H * 0.45);
      }
    }
    if (this.lostT > 0) this.lostT += dt;
    this.descendAnim += (0 - this.descendAnim) * Math.min(1, dt * 7);
    this.shake = Math.max(0, this.shake - dt * 30);
    if (this.swapAnim) this.swapAnim = Math.max(0, this.swapAnim - dt * 5);
    if (this.comboAnim) this.comboAnim = Math.max(0, this.comboAnim - dt * 3);
    this.meterShown += (this.meter - this.meterShown) * Math.min(1, dt * 6);

    // Orb springs & pop-in.
    this.board.eachCell((r, c, o) => {
      if (o.delay > 0) { o.delay -= dt; if (o.delay <= 0) { o.s = 0.01; } return; }
      if (o.flash > 0) o.flash = Math.max(0, o.flash - dt * 3); // mirror glint after a bounce
      o.s += (1 - o.s) * Math.min(1, dt * 12);
      o.vx += (-o.wx * 260 - o.vx * 14) * dt;
      o.vy += (-o.wy * 260 - o.vy * 14) * dt;
      o.wx += o.vx * dt;
      o.wy += o.vy * dt;
    });

    // Pops.
    for (const p of this.pops) {
      if (p.delay > 0) { p.delay -= dt; continue; }
      if (!p.started) {
        p.started = true;
        const col = this.orbColor(p.o);
        this.burst(p.x, p.y, col, 9, 220);
        this.parts.push({ type: 'ring', x: p.x, y: p.y, r0: GRID.R * 0.6, r1: GRID.R * 2.1, life: 0.35, max: 0.35, color: col, width: 4 });
        this.parts.push({ type: 'pop', x: p.x, y: p.y, life: 0.13, max: 0.13 });
        Sound.pop(p.i, this.combo);
        if (p.i % 3 === 0) Haptics.buzz(5);
      }
      p.t += dt;
    }
    U.retain(this.pops, p => p.t < 0.22);

    // Falling orbs.
    for (const f of this.falls) {
      if (f.delay > 0) { f.delay -= dt; continue; }
      f.vy += 1600 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
      if (f.x < GRID.R || f.x > this.W - GRID.R) { f.vx = -f.vx; f.x = U.clamp(f.x, GRID.R, this.W - GRID.R); }
      if (!f.bounced && f.y > this.H - 26) {
        f.bounced = true;
        f.vy = -f.vy * 0.45;
        f.y = this.H - 26;
        this.burst(f.x, f.y, this.orbColor(f.o), 8, 200);
        this.parts.push({ type: 'ring', x: f.x, y: f.y, r0: 4, r1: GRID.R * 1.6, life: 0.3, max: 0.3, color: this.orbColor(f.o), width: 3 });
        if (f.pts) {
          this.pendingPts -= f.pts;
          this.floatText(f.x, this.H - 56 - Math.random() * 18, `+${f.pts}`, this.orbColor(f.o), 15);
          f.pts = 0;
          this.emitHud();
        }
      }
      if (f.bounced) f.life -= dt * 2.2;
      if (!f.bounced && Math.random() < 0.35 && this.parts.length < 400) {
        this.parts.push({ type: 'spark', x: f.x, y: f.y, vx: (Math.random() - 0.5) * 30, vy: -20, life: 0.4, max: 0.4, color: this.orbColor(f.o), size: 2 });
      }
    }
    U.retain(this.falls, f => f.life > 0 && f.y < this.H + 60);

    // Particles.
    for (const p of this.parts) {
      if (p.delay > 0) { p.delay -= dt; continue; }
      if (p.type === 'dust' || p.type === 'shoot') {
        p.t += dt * (p.type === 'shoot' ? 2.2 : 1.6);
        if (p.t >= 1) {
          p.life = 0;
          // A cast to spare lands: its burst and its points (in update, so no frame skip can lose it).
          if (p.type === 'shoot') {
            const col = this.orbColor(p.o);
            this.burst(p.tx, p.ty, col, 12, 200);
            this.parts.push({ type: 'ring', x: p.tx, y: p.ty, r0: 4, r1: GRID.R * 1.8, life: 0.35, max: 0.35, color: col, width: 3 });
            this.floatText(p.tx, p.ty, `+${Scoring.CAST_LEFT}`, this.theme.ui.foil || '#ffd98a', 16);
          }
        }
        continue;
      }
      p.life -= dt;
      if (p.type === 'spark' || p.type === 'drip') { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy = p.vy * 0.96 + 240 * dt; }
      if (p.type === 'ghost') { p.y += p.vy * dt; p.x += Math.sin(this.t * 4 + p.ph) * 40 * dt; }
    }
    U.retain(this.parts, p => p.life > 0);
    if (this.parts.length > 600) this.parts.splice(0, this.parts.length - 600);
    for (const t of this.texts) { t.life -= dt; t.y -= 40 * dt; }
    U.retain(this.texts, t => t.life > 0);
    if (this.banner) { this.banner.t += dt; if (this.banner.t > this.banner.life) this.banner = null; }
  }

  orbColor(o) {
    if (o.kind === 'stone') return '#bdb6cf';
    if (o.kind === 'mirror') return '#e8f4ff';
    if (o.kind === 'shade') return '#9a5cff';
    if (o.kind === 'cauldron') return '#7dffb0';
    if (o.kind === 'spirit') return '#ffffff';
    if (o.color >= 0) return this.theme.orbs[o.color].fill;
    return '#ffffff';
  }

  // ---------- Drawing ----------
  drawSprite(key, x, y, scale = 1, alpha = 1, rot = 0) {
    const s = (this.sprites || Sprites).get(this.theme, key);
    const size = (s.canvas.width / (this.scale * this.dpr)) * scale;
    const g = this.ctx;
    if (alpha !== 1) g.globalAlpha = alpha;
    if (rot) {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.drawImage(s.canvas, -size / 2, -size / 2, size, size);
      g.restore();
    } else {
      g.drawImage(s.canvas, x - size / 2, y - size / 2, size, size);
    }
    if (alpha !== 1) g.globalAlpha = 1;
  }

  // A sprite stretched by `along` in the direction `angle` and by `across`
  // at right angles to it. The art itself stays upright.
  drawStretched(key, x, y, scale, angle, along, across) {
    const s = (this.sprites || Sprites).get(this.theme, key);
    const size = (s.canvas.width / (this.scale * this.dpr)) * scale;
    const g = this.ctx;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(along, across);
    g.rotate(-angle);
    g.drawImage(s.canvas, -size / 2, -size / 2, size, size);
    g.restore();
  }

  drawOrb(o, x, y, scale = 1, alpha = 1, rot = 0) {
    let s = scale;
    if (o.kind === 'spirit') { y += Math.sin(this.t * 3 + o.ph) * 1.5; s *= 1 + Math.sin(this.t * 4 + o.ph) * 0.03; }
    if (FIXED_BLOCKERS.has(o.kind)) { this.drawBlocker(o, x, y, s, alpha); return; }
    if (o.kind === 'comet') { this.drawComet(x, y, o.ang ?? -Math.PI / 4, s, alpha, o.tail ?? 0.5); return; }
    if (o.wander) this.drawMoonlet(x, y, s, alpha, o.ph || 0, false);
    if (o.veil || this.t - o.unveiled < VEIL_LIFT) this.drawVeil(o, x, y, s, alpha, rot);
    else if (o.hex || o.cursed) this.drawEye(o, x, y, s, alpha, rot);
    else if (o.shift) this.drawShift(o, x, y, s, alpha, rot);
    else if (o.kind === 'stone') this.drawStone(o, x, y, s, alpha, rot);
    else this.drawSprite(Sprites.orbKey(o), x, y, s, alpha, rot);
    if (o.wander) this.drawMoonlet(x, y, s, alpha, o.ph || 0, true);
    if (o.crystal) this.drawCrystal(x, y, s, alpha, o.crystal, o.ph || 0);
    if (o.lock) this.drawSprite(this.thornKey(o), x, y, s, alpha);
    if (o.timer > 0) this.drawBlight(o, x, y, s, alpha, rot);
    if (o.token && this.token) this.drawToken(x, y, s, alpha, o.ph || 0, o.token > this.tokenMult);
    if (o.kind === 'star') {
      this.drawSprite('star', x, y, s * (1 + Math.sin(this.t * 5 + o.ph) * 0.05), alpha);
      const g = this.ctx;
      const a = this.t * 2 + o.ph;
      g.fillStyle = `rgba(255,240,180,${0.6 + 0.4 * Math.sin(a * 2)})`;
      for (let i = 0; i < 2; i++) {
        const ang = a + i * Math.PI;
        this.sparkle(x + Math.cos(ang) * GRID.R * 0.95, y + Math.sin(ang) * GRID.R * 0.95, 4);
      }
    }
  }

  // The Comet, as its icon: a ball in the theme's seal colour, lit from within,
  // two cuts engraved on its leading edge and three foil streaks behind it.
  // `ang` is where it heads (canvas radians); `tail` stretches the streaks.
  drawComet(x, y, ang, s = 1, alpha = 1, tail = 1) {
    const g = this.ctx, R = GRID.R * s, ui = this.theme.ui;
    const tint = (hex, a) => `rgba(${hexRgb(hex).join(',')},${a})`;
    g.save();
    g.globalAlpha = alpha;
    const halo = g.createRadialGradient(x, y, R * 0.3, x, y, R * 2.2);
    halo.addColorStop(0, tint(ui.foil, 0.5));
    halo.addColorStop(0.5, tint(ui.seal, 0.22));
    halo.addColorStop(1, tint(ui.seal, 0));
    g.fillStyle = halo;
    g.beginPath(); g.arc(x, y, R * 2.2, 0, Math.PI * 2); g.fill();
    const bx = -Math.cos(ang), by = -Math.sin(ang);
    g.lineCap = 'round';
    // The icon's streaks: [offset across, start, end, width], in orb radii.
    for (const [off, from, to, w] of [[0, 1.2, 3.85, 0.36], [0.58, 1.05, 2.83, 0.22], [-0.58, 1.05, 2.83, 0.22]]) {
      const len = from + (to - from) * 1.35 * tail;
      const x0 = x + (bx * from - by * off) * R, y0 = y + (by * from + bx * off) * R;
      const x1 = x + (bx * len - by * off) * R, y1 = y + (by * len + bx * off) * R;
      const gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, '#ffe9b0');
      gr.addColorStop(0.35, ui.foil);
      gr.addColorStop(0.75, tint(ui.seal, 0.6));
      gr.addColorStop(1, tint(ui.seal, 0));
      g.strokeStyle = gr;
      g.lineWidth = w * R;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
    g.restore();
    this.drawSprite('comet', x, y, s, alpha);
    g.save();
    g.globalAlpha = alpha;
    g.strokeStyle = jetOf(this.theme);
    g.lineCap = 'round';
    g.lineWidth = R * 0.11;
    g.beginPath(); g.arc(x, y, R * 0.68, ang - 1.1, ang + 1.1); g.stroke();
    g.lineWidth = R * 0.09;
    g.beginPath(); g.arc(x, y, R * 0.42, ang - 0.85, ang + 0.85); g.stroke();
    // Its shine stays on top, lit from the upper left whichever way it heads.
    g.fillStyle = 'rgba(255,255,255,0.92)';
    const r = R * 0.81;
    g.beginPath(); g.ellipse(x - r * 0.4, y - r * 0.5, r * 0.24, r * 0.12, -0.7, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  // Mirrors, nightshade and cauldrons (BlockerArt in render.js): still art
  // from sprites, and live over it the foil's glint while it passes, the
  // brew's bubbles, the boil-over and the bloom. Board units about the
  // piece's centre, r an orb's radius.
  drawBlocker(o, x, y, s, alpha) {
    const g = this.ctx, A = BlockerArt, r = GRID.R * 0.9, TAU = Math.PI * 2;
    const tt = this.t + (o.ph || 0) * 2; // each piece glints in its own time
    const foil = () => Lacquer.foilGrad(g, this.theme.ui.foil, tt, r);
    // Draw `fn` about the piece's centre, at scale k.
    const at = (k, fn) => { g.save(); g.globalAlpha = alpha; g.translate(x, y); g.scale(k, k); fn(); g.restore(); };
    if (o.kind === 'mirror') {
      // Chrome glass holding the sky, in a beaded foil frame. A bar of light
      // sweeps over it now and then; a shot glancing off it lights it up.
      const flash = o.flash > 0 ? o.flash : 0, k = (tt * 0.6) % 2, gr = r * A.GLASS;
      if (flash) at(s, () => Lacquer.glow(g, 0, 0, r * 0.6, r * 1.8, '#ffffff', 0.55 * flash));
      this.drawSprite('mirror', x, y, s, alpha);
      if (A.glinting(tt) || k < 1 || flash) {
        at(s, () => {
          if (A.glinting(tt)) A.ring(g, r, foil());
          if (k < 1) A.sweep(g, k, gr);
          if (flash) { g.fillStyle = `rgba(255,255,255,${0.6 * flash})`; g.beginPath(); g.arc(0, 0, gr, 0, TAU); g.fill(); }
        });
      }
      this.drawSprite('mirrorTop', x, y, s, alpha);
    } else if (o.kind === 'shade') {
      // A tarot seal, breathing as it creeps. In flower (walled in, about to
      // bloom) it glows and swells, foil rays turn behind it and a flower
      // opens on it, ready to bloom at the end of the cast.
      const flower = !!o.flower, beat = 0.5 + 0.5 * Math.sin(this.t * 5);
      const k = s * (flower ? 1.02 + beat * 0.06 : 1 + Math.sin(this.t * 3 + (o.ph || 0)) * 0.04);
      if (flower) {
        at(k, () => Lacquer.glow(g, 0, 0, r * 0.5, r * 1.6, this.theme.ui.foil, 0.35 * (0.6 + 0.4 * beat)));
        this.drawSprite('shadeRays', x, y, k, alpha, this.t * 0.25);
      }
      this.drawSprite(flower ? 'shadeFlower' : 'shade', x, y, k, alpha);
      if (A.glinting(tt)) at(k, () => A.sprig(g, r, foil(), flower));
      this.drawSprite('shadeTop', x, y, k, alpha);
      if (flower) this.drawSprite('shadeBloom', x, y - r * 0.45 * k, k * (0.9 + 0.1 * beat), alpha, this.t * 0.2);
    } else {
      // Cauldron: a pip lights and the brew rises with each pop beside it,
      // bubbling harder as it fills; full, it boils over.
      const c = Math.min(o.charge || 0, CAULDRON_FULL), lvl = c / CAULDRON_FULL, P = A.pot(r);
      if (c > 0) this.drawSprite('brewGlow', x, y + P.my * s, s, alpha * (0.1 + 0.14 * lvl));
      this.drawSprite(`cauldron:${c}`, x, y, s, alpha);
      at(s, () => {
        if (A.glinting(tt)) A.potFoil(g, r, foil());
        A.lipShine(g, r);
        const { sy } = A.surface(r, c), n = c >= CAULDRON_FULL ? 7 : Math.round((c * 6) / CAULDRON_FULL), spread = P.mrx * 0.5, rise = r * (0.45 + 0.45 * lvl);
        g.fillStyle = A.BREW_HI;
        for (let i = 0; i < n; i++) {
          const q = (tt * (0.55 + 0.12 * (i % 3)) + i / n) % 1;
          g.globalAlpha = alpha * (1 - q) * 0.9;
          g.beginPath(); g.arc(Math.sin(i * 2.4) * spread + Math.sin(tt * 2.5 + i) * spread * 0.12, sy - q * rise, r * 0.07 * (0.55 + 0.6 * q), 0, TAU); g.fill();
        }
        if (c < CAULDRON_FULL) return;
        // Boiling over: green runs down the pot and sparks in the Prism
        // Orb's colours fly up out of it.
        g.globalAlpha = alpha;
        g.fillStyle = A.BREW;
        for (const [dx, len] of [[-0.52, 0.34], [0.06, 0.46], [0.5, 0.28]]) {
          const y0 = P.my + P.mry * 0.5, l = r * len * (0.85 + 0.15 * Math.sin(tt * 4 + dx * 9));
          g.beginPath(); g.moveTo(r * (dx - 0.09), y0); g.lineTo(r * (dx - 0.06), y0 + l); g.arc(r * dx, y0 + l, r * 0.07, Math.PI, 0, true); g.lineTo(r * (dx + 0.09), y0); g.fill();
        }
        for (let i = 0; i < 7; i++) {
          const q = (tt * 0.9 + i / 7) % 1;
          g.globalAlpha = alpha * (1 - q);
          Lacquer.sparkle(g, Math.sin(i * 2.1) * r * (0.3 + q * 0.7), P.my - r * 0.1 - q * r * 0.9, r * (0.16 - q * 0.08), A.PRISM[i % A.PRISM.length]);
        }
      });
    }
  }

  // Festival collectible: a pulsing ring and a badge with its symbol. A great
  // one has a golden badge and twinkling rays turning round it.
  drawToken(x, y, s, alpha, ph, great) {
    const g = this.ctx, R = GRID.R * s;
    g.save();
    g.globalAlpha = alpha * (great ? 0.8 + 0.2 * Math.sin(this.t * 4 + ph) : 0.55 + 0.35 * Math.sin(this.t * 4 + ph));
    g.strokeStyle = great ? '#ffd34d' : this.token.color;
    g.lineWidth = (great ? 3.5 : 2.5) * s;
    g.beginPath(); g.arc(x, y, R * 1.04, 0, Math.PI * 2); g.stroke();
    if (great) {
      g.fillStyle = '#fff3b0';
      for (let i = 0; i < 4; i++) {
        const a = this.t * 1.2 + ph + (i * Math.PI) / 2, rx = x + Math.cos(a) * R * 1.3, ry = y + Math.sin(a) * R * 1.3;
        const k = R * (0.26 + 0.08 * Math.sin(this.t * 5 + i));
        g.beginPath(); g.moveTo(rx, ry - k); g.lineTo(rx + k * 0.32, ry); g.lineTo(rx, ry + k); g.lineTo(rx - k * 0.32, ry); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(rx - k, ry); g.lineTo(rx, ry + k * 0.32); g.lineTo(rx + k, ry); g.lineTo(rx, ry - k * 0.32); g.closePath(); g.fill();
      }
    }
    g.restore();
    this.drawSprite(`${great ? 'tokenGreat' : 'token'}:${this.token.glyph}`, x, y + Math.sin(this.t * 3 + ph) * 1.2, s, alpha);
  }

  // Veiled orb: a smoke-glass ball whose smoke drifts through the colours in
  // play, one at a time, each change sweeping across it patch by patch, so it
  // never gives the hidden one away. As the veil lifts (lift 0 to 1, from
  // o.unveiled unless given) the smoke settles into the orb's own colour and
  // the orb shows through. The glass is a sprite; the smoke is cached puffs,
  // one per colour, crossfaded.
  drawVeil(o, x, y, s, alpha, rot = 0, lift = o.veil ? 0 : U.clamp((this.t - o.unveiled) / VEIL_LIFT, 0, 1)) {
    const ease = k => k * k * (3 - 2 * k), L = ease(lift);
    if (L > 0) this.drawSprite(Sprites.orbKey(o), x, y, s, alpha * L, rot);
    if (lift >= 1) return;
    const g = this.ctx, R = GRID.R * 0.9 * s, a = alpha * (1 - L), t = this.t + (o.ph || 0) * 3;
    const cols = this.smokeColors(), n = cols.length, settle = ease(Math.min(1, lift * 1.6)), keep = 1 - settle * settle;
    const puff = (key, px, py, r, w) => { if (w > 0.01) this.drawSprite(`puff:${key}`, px, py, r / (GRID.R * PUFF_R), w); };
    this.drawSprite('veilGlass', x, y, s, a);
    g.save();
    g.beginPath(); g.arc(x, y, R * 0.97, 0, Math.PI * 2); g.clip();
    for (let i = 0; i < 5; i++) {
      const ang = t * (0.4 + 0.08 * i) + i * 1.3, px = x + Math.cos(ang) * R * 0.34, py = y + Math.sin(ang * 1.3) * R * 0.28 + R * 0.06;
      const fr = R * (0.48 + 0.08 * (i % 2)) * (1 + lift), k = t * 0.75 - i * 0.12, j = Math.floor(k), f = ease(k - j);
      puff(cols[((j % n) + n) % n], px, py, fr, a * (1 - f * f) * keep);
      puff(cols[(((j + 1) % n) + n) % n], px, py, fr, a * f * keep);
      puff(o.color, px, py, fr, a * settle);
    }
    // Pale wisps over the colour keep it reading as smoke, and stars twinkle in it.
    for (let i = 0; i < 3; i++) {
      const ang = -t * (0.5 + 0.12 * i) + i * 2.1;
      puff('w', x + Math.cos(ang) * R * 0.3, y + Math.sin(ang * 1.1) * R * 0.3, R * 0.28, a);
    }
    for (let i = 0; i < 6; i++) {
      g.globalAlpha = a * (0.5 + 0.5 * Math.sin(t * 3 + i * 2.1));
      Lacquer.sparkle(g, x + Math.cos(i * 2.4) * R * 0.55, y + Math.sin(i * 1.7) * R * 0.5 - R * 0.1, R * 0.06, '#ffffff');
    }
    g.restore();
    this.drawSprite('veilTop', x, y, s, a);
  }

  // The colours a veil's smoke drifts through: those still in play (all the
  // deck's where there is no level, as in a lesson). Worked out once a frame.
  smokeColors() {
    if (this.smokeAt !== this.t || !this.smoke) {
      this.smokeAt = this.t;
      const all = this.theme.orbs.map((_, i) => i);
      const pal = this.level && this.level.palette ? this.level.palette : all;
      const on = this.board ? this.presentColors() : null;
      const live = on ? pal.filter(k => on.has(k)) : pal;
      this.smoke = live.length ? live : pal;
    }
    return this.smoke;
  }

  // Crystal shell: a clear cut hexagon over the orb, in a frosted frame while
  // it has two hits left (sprites), its glint twinkling now and then.
  drawCrystal(x, y, s, alpha, hp, ph = 0) {
    this.drawSprite(`crystal:${hp > 1 ? 2 : 1}`, x, y, s, alpha);
    const k = (this.t * 0.45 + ph / (Math.PI * 2)) % 1;
    if (k >= 0.25) return;
    const g = this.ctx, a = Math.sin((k / 0.25) * Math.PI), r = GRID.R * 0.9 * s;
    g.globalAlpha = alpha * a;
    Lacquer.sparkle(g, x, y + Shell.glint(r, hp), r * 0.24 * (0.5 + 0.5 * a), '#ffffff');
    g.globalAlpha = 1;
  }

  // Which of the bramble wreath's three turns a thorn lock wears, so locks
  // side by side don't match.
  thornKey(o) {
    const v = Math.floor(((o.ph || 0) / (Math.PI * 2)) * 3) % 3;
    return v ? `thorns:${v}` : 'thorns';
  }

  // A sprite breaking into wedges, flung out and falling as k (eased) runs 0 to 1.
  drawPieces(key, x, y, k, s = 1, n = 7) {
    const g = this.ctx, R = GRID.R * 0.9 * s, sp = (this.sprites || Sprites).get(this.theme, key);
    const size = (sp.canvas.width / (this.scale * this.dpr)) * s;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2, w = Math.PI / n;
      g.save();
      g.globalAlpha = 1 - k;
      g.translate(x + Math.cos(a) * k * R * 0.9, y + Math.sin(a) * k * R * 0.9 + k * k * R * 0.9);
      g.rotate(k * (i % 2 ? 0.7 : -0.7));
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R * 2, a - w, a + w); g.closePath(); g.clip();
      g.drawImage(sp.canvas, -size / 2, -size / 2, size, size);
      g.restore();
    }
  }

  // Shards of ice flying off an orb (k eased, 0 to 1): `size` in orb radii.
  drawIceShards(x, y, k, n, size, seed, s = 1) {
    const g = this.ctx, R = GRID.R * 0.9 * s, sz = size * R * (1 - k * 0.6);
    g.save();
    g.globalAlpha = 1 - k;
    g.fillStyle = 'rgba(235,250,255,0.95)'; g.strokeStyle = Lacquer.rgba(jetOf(this.theme), 0.8); g.lineWidth = R * 0.03;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + seed, d = R * (0.8 + k * 0.9);
      g.save();
      g.translate(x + Math.cos(a) * d, y + Math.sin(a) * d + k * k * R * 0.6);
      g.rotate(a + k * 4);
      g.beginPath(); g.moveTo(-sz, -sz * 0.4); g.lineTo(sz, -sz * 0.1); g.lineTo(-sz * 0.2, sz * 0.6); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    g.restore();
  }

  // The first hit on a crystal shell (k 0 to 1): the frosted frame knocked
  // off, a ring of light and four shards of frost.
  drawCrystalCrack(x, y, k, { s = 1 } = {}) {
    if (k <= 0 || k >= 1) return;
    const g = this.ctx;
    g.save();
    g.strokeStyle = `rgba(223,246,255,${1 - k})`; g.lineWidth = 2.5 * (1 - k) * s;
    g.beginPath(); g.arc(x, y, GRID.R * s * (0.9 + 0.5 * k), 0, Math.PI * 2); g.stroke();
    g.restore();
    this.drawIceShards(x, y, k * k * (3 - 2 * k), 4, 0.14, 0.4, s);
  }

  // The last hit (k 0 to 1): the shell splits into wedges flung out and
  // falling, with shards of ice and a ring of light.
  drawCrystalShatter(x, y, k, { s = 1 } = {}) {
    if (k <= 0 || k >= 1) return;
    const g = this.ctx, K = k * k * (3 - 2 * k);
    this.drawPieces('crystal:1', x, y, K, s);
    this.drawIceShards(x, y, K, 9, 0.16, 0.2, s);
    if (k < 0.5) {
      const q = k / 0.5;
      g.save();
      g.strokeStyle = `rgba(223,246,255,${1 - q})`; g.lineWidth = 3 * (1 - q) * s;
      g.beginPath(); g.arc(x, y, GRID.R * s * (0.7 + 1.2 * q), 0, Math.PI * 2); g.stroke();
      g.restore();
    }
  }

  // Thorns breaking off (k 0 to 1): the wreath in wedges flung out and
  // falling, and a ring of the deck's foil.
  drawThornBreak(x, y, k, { key = 'thorns', s = 1 } = {}) {
    if (k <= 0 || k >= 1) return;
    this.drawPieces(key, x, y, k * k * (3 - 2 * k), s);
    if (k < 0.5) {
      const g = this.ctx, q = k / 0.5;
      g.save();
      g.strokeStyle = Lacquer.rgba(this.theme.ui.foil, 1 - q); g.lineWidth = 3 * (1 - q) * s;
      g.beginPath(); g.arc(x, y, GRID.R * s * (0.8 + q), 0, Math.PI * 2); g.stroke();
      g.restore();
    }
  }

  // Hex orb: the orb is an eye between lacquered lids (Eye in render.js),
  // turned to look at the launcher and following your aim, blinking now and
  // then. The cursed orb in the launcher glares up at the sky, lids part shut.
  // The lids are sprites, one for each sixteenth open a blink passes through.
  drawEye(o, x, y, s, alpha, rot = 0) {
    const g = this.ctx, r = GRID.R * 0.9 * s, cursed = !o.hex;
    const level = Eye.level(cursed, Eye.blink(this.t, (o.ph || 0) * 0.37 + 0.5));
    let [lx, ly] = cursed ? [0, -1] : this.hexLook(x, y);
    // Tumbling as it falls, it still looks your way.
    if (rot) [lx, ly] = [lx * Math.cos(rot) + ly * Math.sin(rot), ly * Math.cos(rot) - lx * Math.sin(rot)];
    g.save();
    g.translate(x, y);
    if (rot) g.rotate(rot);
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.clip();
    Eye.almond(g, r, level / 16); g.clip();
    this.drawSprite(Sprites.orbKey(o), lx * r * 0.12, ly * r * 0.1, s, alpha);
    g.restore();
    this.drawSprite(`lids:${level}`, x, y, s, alpha, rot);
  }

  // Where a hex orb at (x, y) looks: a unit vector toward the launcher,
  // nudged along the aim so the eyes follow it. (A lesson has no aim.)
  hexLook(x, y) {
    const a = Number.isFinite(this.aim?.angle) ? this.aim.angle : Math.PI / 2;
    const tx = (this.shooterX ?? x) + Math.cos(a) * 60, ty = (this.shooterY ?? y + 200) - Math.sin(a) * 60;
    const d = Math.hypot(tx - x, ty - y) || 1;
    return [(tx - x) / d, (ty - y) / d];
  }

  // Hourglass orb: stone spreads over it a step each cast (Blight in
  // render.js), the count on a stone tablet. Still, it is one sprite per
  // colour and count. For 0.4 s after a tick the stone spreads and the count
  // turns over, drawn live from sprites of the parts that never change. With
  // two casts or fewer its spreading edge glows.
  drawBlight(o, x, y, s, alpha, rot) {
    const g = this.ctx, left = o.timer, r = GRID.R * 0.9, key = `blight:${o.color}.${left}`;
    const dt = o.tickT == null || left >= HOURGLASS_CASTS ? Infinity : this.t - o.tickT;
    const since = dt >= 0 ? dt : Infinity, ticking = since < Blight.TICK;
    if (left > 2 && !ticking) { this.drawSprite(key, x, y, s, alpha, rot); return; }
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y); g.rotate(rot); g.scale(s, s);
    if (left <= 2) Blight.glow(g, this.theme, left, since, r, this.t);
    if (!ticking) this.drawSprite(key, 0, 0);
    else Blight.paint(g, this.theme, left, since, r, {
      skin: () => this.drawSprite('stoneSkin', 0, 0),
      glyph: () => this.drawSprite(`paleGlyph:${o.color}`, 0, 0),
      shine: () => this.drawSprite('blightShine', 0, 0),
      plate: urgent => this.drawSprite(urgent ? 'blightPlate:u' : 'blightPlate', 0, 0),
    });
    g.restore();
  }

  // Shifting orb: the colour it takes next waits in a bubble at its lower
  // left (Shifter in render.js). For SWELL seconds after a shift the bubble
  // swells into the orb, over the colour it had, and the colour after that
  // pops into a fresh bubble. A lesson gives the next colour (o.next).
  drawShift(o, x, y, s, alpha, rot = 0) {
    const g = this.ctx, r = GRID.R * 0.9 * s, S = Shifter, cos = Math.cos(rot), sin = Math.sin(rot);
    const since = o.shiftT == null ? Infinity : Math.max(0, this.t - o.shiftT);
    const next = o.next ?? this.nextShift(o.color), bob = Math.sin(this.t * 2.2 + (o.ph || 0)) * 0.03;
    // A point in orb radii from its centre, turned as the orb tumbles.
    const at = (u, v) => [x + (u * cos - v * sin) * r, y + (u * sin + v * cos) * r];
    let k = 1;
    if (since < S.SWELL) {
      const e = S.ease(since / S.SWELL), [mx, my] = at(-S.AT * (1 - e), S.AT * (1 - e));
      this.drawSprite(Sprites.orbKey({ kind: 'n', color: o.was ?? o.color }), x, y, s, alpha, rot);
      this.drawSprite(Sprites.orbKey(o), mx, my, s * (S.SIZE + (1 - S.SIZE) * e), alpha, rot);
      k = S.grown(since);
    } else {
      this.drawSprite(Sprites.orbKey(o), x, y, s, alpha, rot);
      if (since < S.POP[0] + S.POP[1]) k = S.grown(since);
    }
    if (k <= 0.025) return;
    const [bx, by] = at(-S.AT, S.AT + bob);
    g.save(); g.globalAlpha *= alpha; S.back(g, this.theme, bx, by, r, k); g.restore();
    this.drawSprite(Sprites.orbKey({ kind: 'n', color: next }), bx, by, s * S.SIZE * k, alpha, rot);
    g.save(); g.globalAlpha *= alpha; S.front(g, this.theme, bx, by, r, k, rot); g.restore();
  }

  // The colour a shifting orb of `color` takes after the next cast: the next
  // colour still in play, in the level's order (Board.shiftColors' rule).
  // Worked out once a frame.
  nextShift(color) {
    if (!this.board || !this.level) return color;
    if (this.cycleT !== this.t) {
      const inPlay = this.presentColors();
      this.cycle = this.level.palette.filter(k => inPlay.has(k));
      this.cycleT = this.t;
    }
    const cyc = this.cycle;
    return cyc.length ? cyc[(cyc.indexOf(color) + 1) % cyc.length] : color;
  }

  // Tombstone: a runestone (Runestone in render.js). The stone and its
  // carving are sprites; the glow between them breathes, each stone in its
  // own time.
  drawStone(o, x, y, s, alpha, rot = 0) {
    const glow = Runestone.GLOW * (0.55 + 0.45 * Math.sin(this.t * 2.2 + (o.ph || 0) * 3));
    this.drawSprite('runeBase', x, y, s, alpha, rot);
    this.drawSprite('runeGlow', x, y, s, alpha * glow, rot);
    this.drawSprite('runeTop', x, y, s, alpha, rot);
  }

  // Wandering orb: a tiny moon on a tilted gold orbit ("planet" means
  // wanderer). Drawn in two halves, the far one before the orb and the near
  // one after, so the moon passes behind it and then in front.
  drawMoonlet(x, y, s, alpha, ph, front) {
    const g = this.ctx, R = GRID.R * s, rx = R * 1.32, ry = R * 0.36;
    const a = this.t * 1.5 + ph, mx = Math.cos(a) * rx, my = Math.sin(a) * ry;
    g.save();
    g.translate(x, y);
    g.rotate(-0.35);
    g.strokeStyle = this.theme.ui.foil;
    g.lineWidth = R * 0.08;
    g.globalAlpha = alpha * (front ? 0.9 : 0.5);
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); g.stroke();
    g.globalAlpha = alpha;
    if ((Math.sin(a) > 0) === front) {
      const m = R * (front ? 0.28 : 0.23);
      const gr = g.createRadialGradient(mx - m * 0.35, my - m * 0.35, m * 0.1, mx, my, m);
      gr.addColorStop(0, '#fffaf0'); gr.addColorStop(0.6, '#d9d3e6'); gr.addColorStop(1, '#8c84a3');
      g.shadowColor = 'rgba(255,240,200,0.8)'; g.shadowBlur = R * 0.4;
      g.fillStyle = gr;
      g.beginPath(); g.arc(mx, my, m, 0, Math.PI * 2); g.fill();
      g.shadowBlur = 0;
      g.fillStyle = 'rgba(70,60,100,0.35)';
      g.beginPath(); g.arc(mx + m * 0.25, my + m * 0.1, m * 0.22, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  }

  sparkle(x, y, s) {
    const g = this.ctx;
    g.beginPath();
    g.moveTo(x, y - s);
    g.quadraticCurveTo(x, y, x + s, y);
    g.quadraticCurveTo(x, y, x, y + s);
    g.quadraticCurveTo(x, y, x - s, y);
    g.quadraticCurveTo(x, y, x, y - s);
    g.fill();
  }

  draw() {
    const g = this.ctx;
    g.setTransform(this.scale * this.dpr, 0, 0, this.scale * this.dpr, 0, 0);
    g.clearRect(0, 0, this.W, this.H);
    if (this.shake > 0 && !U.reducedMotion()) g.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    const off = -this.scrollY + this.descendAnim;
    const board = this.board;

    // Danger line.
    const closeness = this.dangerCloseness(off);
    if (this.level.layout !== 'reveal') {
      g.save();
      g.strokeStyle = closeness > 0 ? this.theme.ui.danger : 'rgba(255,255,255,0.18)';
      g.globalAlpha = 0.35 + closeness * 0.5 * (0.6 + 0.4 * Math.sin(this.t * 8));
      g.setLineDash([6, 8]);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, this.dangerY);
      g.lineTo(this.W, this.dangerY);
      g.stroke();
      g.restore();
    } else if (this.scrollY > 4) {
      // Hint that the sky continues above.
      const grad = g.createLinearGradient(0, 0, 0, 40);
      grad.addColorStop(0, 'rgba(255,255,255,0.12)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, this.W, 40);
    }

    // Gilded ceiling.
    if (off > -12) {
      g.save();
      g.strokeStyle = this.theme.ui.accent;
      g.globalAlpha = 0.5;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(0, off + 1);
      g.lineTo(this.W, off + 1);
      g.stroke();
      g.fillStyle = this.theme.ui.accent;
      for (let x = GRID.R; x < this.W; x += GRID.D) {
        g.beginPath();
        g.moveTo(x, off - 2);
        g.lineTo(x + 3, off + 1);
        g.lineTo(x, off + 4);
        g.lineTo(x - 3, off + 1);
        g.fill();
      }
      g.restore();
    }

    // The field. Wandering and shifting orbs go on top, so their moons'
    // orbits and their bubbles aren't hidden under the orbs around them.
    const jitter = this.lostT > 0 ? Math.min(3, this.lostT * 4) : 0;
    const field = wander => board.eachCell((r, c, o) => {
      if (!(o.wander || o.shift) !== !wander) return;
      const y = board.y(r) + off + o.wy;
      if (y < -GRID.D || y > this.H + GRID.D || o.delay > 0) return;
      const x = board.x(r, c) + o.wx + (jitter ? (Math.random() - 0.5) * jitter : 0);
      const s = o.s < 1 ? U.easeOutBack(Math.min(1, o.s)) : o.s;
      this.drawOrb(o, x, y, s);
    });
    field(false);
    field(true);
    // Eclipse: the sky goes dark; only the sun orb glows through.
    if (this.eclipse) {
      g.fillStyle = 'rgba(5,0,15,0.62)';
      g.fillRect(-10, -10, this.W + 20, this.dangerY + 10);
      board.eachCell((r, c, o) => {
        if (!o.sun) return;
        const x = board.x(r, c) + o.wx, y = board.y(r) + off + o.wy;
        const pulse = 1 + Math.sin(this.t * 5) * 0.12;
        const rg = g.createRadialGradient(x, y, GRID.R * 0.6, x, y, GRID.R * 2.6 * pulse);
        rg.addColorStop(0, 'rgba(255,211,77,0.7)');
        rg.addColorStop(1, 'rgba(255,140,40,0)');
        g.fillStyle = rg;
        g.beginPath(); g.arc(x, y, GRID.R * 2.6 * pulse, 0, Math.PI * 2); g.fill();
        this.drawOrb(o, x, y, 1.05);
        g.save();
        g.translate(x, y);
        g.rotate(this.t);
        g.strokeStyle = '#ffd34d'; g.lineWidth = 2;
        for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(GRID.R * 1.1, 0); g.lineTo(GRID.R * 1.45, 0); g.stroke(); }
        g.restore();
      });
    }

    // Occasional shimmer sweeping across the field.
    const sweep = (this.t * 0.35) % 3;
    if (sweep < 1) {
      if (!this.shimmer) {
        this.shimmer = g.createLinearGradient(-60, 0, 60, 0);
        this.shimmer.addColorStop(0, 'rgba(255,255,255,0)');
        this.shimmer.addColorStop(0.5, 'rgba(255,255,255,0.07)');
        this.shimmer.addColorStop(1, 'rgba(255,255,255,0)');
      }
      g.save();
      g.translate(-100 + sweep * (this.W + 200), 0);
      g.fillStyle = this.shimmer;
      g.fillRect(-60, 0, 120, this.dangerY);
      g.restore();
    }

    // Aim guide (or a hint after a pause).
    if (this.phase === 'aim' && this.aim.valid) this.drawAim(off);
    else this.drawHint(off);

    // Projectile.
    if (this.proj) {
      const p = this.proj;
      const col = p.kind === 'n' ? this.theme.orbs[p.color].fill : '#ffffff';
      if (p.kind !== 'comet') p.trail.forEach((pt, i) => {
        g.globalAlpha = (i / p.trail.length) * 0.4;
        g.fillStyle = col;
        g.beginPath();
        g.arc(pt.x, pt.y, GRID.R * (0.3 + 0.6 * i / p.trail.length), 0, Math.PI * 2);
        g.fill();
      });
      g.globalAlpha = 1;
      // Stretched along its flight, so it reads as fast.
      const prev = p.trail[p.trail.length - 3];
      const ang = prev ? Math.atan2(p.y - prev.y, p.x - prev.x) : -Math.PI / 2;
      const key = Sprites.orbKey(p.kind === 'n' ? { kind: 'n', color: p.color } : { kind: p.kind });
      if (p.kind === 'comet') this.drawComet(p.x, p.y, ang, 1.15);
      else if (p.cursed) this.drawEye({ kind: 'n', color: p.color, cursed: true }, p.x, p.y, 1, 1, ang + Math.PI / 2); // glaring where it flies
      else this.drawStretched(key, p.x, p.y, 1, ang, 1.2, 0.86);
    }

    // Pops.
    for (const p of this.pops) {
      if (!p.started) { this.drawOrb(p.o, p.x, p.y, 1); continue; }
      const k = p.t / 0.22;
      this.drawOrb(p.o, p.x, p.y, 1 + k * 0.45, 1 - k);
    }
    // Falls.
    for (const f of this.falls) this.drawOrb(f.o, f.x, f.y, 1, Math.max(0, Math.min(1, f.life)), f.rot);

    this.drawParticles();
    this.drawShooter();

    // Floating texts.
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(20,0,40,0.7)';
    for (const t of this.texts) {
      const k = t.life / t.max, age = t.max - t.life;
      // Each one pops in with a little overshoot, then drifts and fades.
      const pop = age < 0.18 ? U.easeOutBack(age / 0.18) : 1;
      g.globalAlpha = Math.min(1, k * 2);
      g.font = `800 ${t.size}px Nunito, system-ui, sans-serif`;
      g.save();
      g.translate(t.x, t.y);
      g.scale(pop, pop);
      g.fillStyle = t.color;
      Icons.text(g, t.text, 0, 0, t.size, { colors: Icons.colors(this.theme.ui), stroke: true }); // '+3 ✨': the stardust icon
      g.restore();
    }
    g.globalAlpha = 1;

    // Soft vignette, plus a cold dimming when the level is lost.
    if (!this.vignette || this.vignetteH !== this.H) {
      this.vignetteH = this.H;
      this.vignette = g.createRadialGradient(this.W / 2, this.H * 0.45, this.H * 0.35, this.W / 2, this.H * 0.45, this.H * 0.8);
      this.vignette.addColorStop(0, 'rgba(0,0,0,0)');
      this.vignette.addColorStop(1, 'rgba(0,0,10,0.45)');
    }
    g.fillStyle = this.vignette;
    g.fillRect(-10, -10, this.W + 20, this.H + 20);
    if (this.lostT > 0) {
      g.fillStyle = `rgba(20,0,30,${Math.min(0.45, this.lostT * 0.6)})`;
      g.fillRect(-10, -10, this.W + 20, this.H + 20);
    }
    // The edges throb red while the sky is within two rows of the line.
    if (closeness > 0.34 && (this.phase === 'aim' || this.phase === 'fly' || this.phase === 'settle')) {
      if (!this.redVignette || this.redVignetteH !== this.H) {
        this.redVignetteH = this.H;
        this.redVignette = g.createRadialGradient(this.W / 2, this.H * 0.5, this.H * 0.3, this.W / 2, this.H * 0.5, this.H * 0.75);
        this.redVignette.addColorStop(0, 'rgba(255,40,70,0)');
        this.redVignette.addColorStop(1, 'rgba(255,40,70,0.6)');
      }
      g.globalAlpha = Math.min(1, (closeness - 0.34) * 1.6) * (0.5 + 0.5 * Math.sin(this.t * 6));
      g.fillStyle = this.redVignette;
      g.fillRect(-10, -10, this.W + 20, this.H + 20);
      g.globalAlpha = 1;
    }

    if (this.banner) this.drawBanner();
  }

  drawAim(off) {
    const g = this.ctx;
    if (this.aim.traceAngle !== this.aim.angle || !this.aim.trace || this.aim.traceOff !== this.offsetY()) {
      this.aim.trace = this.board.trace(this.shooterX, this.shooterY, this.aim.angle, this.offsetY(), this.traceOpts(this.loaded));
      this.aim.traceAngle = this.aim.angle;
      this.aim.traceOff = this.offsetY();
    }
    const tr = this.aim.trace;
    // The skill-shot lesson shows the whole path, in the skill shot's colour once it slips through.
    const full = this.foresight > 0 || this.loaded === 'comet' || this.level.skillAssist;
    const kind = this.loaded || 'n';
    const col = this.level.skillAssist && tr.slips?.length ? '#9ff3ff' : kind === 'n' ? this.theme.orbs[this.current.color].fill : kind === 'comet' ? '#ffb347' : '#ffffff';
    // Length limit: up to the first bounce plus a bit, unless foreseeing.
    let limit = Infinity;
    if (!full) {
      let acc = 0;
      for (let i = 1; i < tr.points.length; i++) {
        acc += Math.hypot(tr.points[i].x - tr.points[i - 1].x, tr.points[i].y - tr.points[i - 1].y);
        if (i === 1) limit = acc + 150;
      }
      limit = Math.min(limit, this.eclipse ? 110 : 520);
    }
    const spacing = 18;
    let dist = (this.t * 60) % spacing;
    let walked = 0;
    g.fillStyle = col;
    for (let i = 1; i < tr.points.length; i++) {
      const a = tr.points[i - 1], b = tr.points[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      while (dist < walked + len && dist < limit) {
        const k = (dist - walked) / len;
        const x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k;
        const fade = full ? 0.9 : 1 - dist / limit;
        g.globalAlpha = Math.max(0, fade) * 0.9;
        g.beginPath();
        g.arc(x, y, 3.2 + (dist < 40 ? 1 : 0), 0, Math.PI * 2);
        g.fill();
        dist += spacing;
      }
      walked += len;
      if (dist >= limit) break;
    }
    g.globalAlpha = 1;
    // Ghost orb where it will land (Crystal Ball).
    if (this.foresight > 0 && tr.cell) {
      const [r, c] = tr.cell;
      g.globalAlpha = 0.35 + 0.15 * Math.sin(this.t * 6);
      this.drawOrb(kind === 'n' ? { kind: 'n', color: this.current.color, hex: !!this.current.cursed } : { kind }, this.board.x(r, c), this.board.y(r) + off);
      g.globalAlpha = 1;
    }
  }

  drawShooter() {
    const g = this.ctx, x = this.shooterX, y = this.shooterY, th = this.theme;
    const R = GRID.R;
    // The launcher's gradients only change when it moves (on resize).
    let fx = this.shooterFx;
    if (!fx || fx.x !== x || fx.y !== y) {
      fx = this.shooterFx = { x, y };
      fx.meter = g.createLinearGradient(x - R * 2.3, y, x + R * 2.3, y);
      fx.meter.addColorStop(0, '#7ef0ff');
      fx.meter.addColorStop(1, '#ff8ce6');
    }
    // Astrolabe: a ring with rotating rune marks.
    g.save();
    g.translate(x, y);
    g.strokeStyle = th.ui.accent;
    g.globalAlpha = 0.55;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, 0, R * 1.75, 0, Math.PI * 2);
    g.stroke();
    g.rotate(this.t * 0.4);
    for (let i = 0; i < 12; i++) {
      g.rotate(Math.PI / 6);
      g.beginPath();
      g.moveTo(R * 1.55, 0);
      g.lineTo(R * (i % 3 === 0 ? 2.05 : 1.85), 0);
      g.stroke();
    }
    g.restore();

    // A pulsing ring when the Cosmic Meter is nearly full.
    if (this.meterShown >= 0.75 && !this.loaded) {
      const k = 0.5 + 0.5 * Math.sin(this.t * 7);
      g.save();
      g.globalAlpha = 0.45 + 0.45 * k;
      g.strokeStyle = '#9ff3ff';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x, y, R * (2.6 + 0.15 * k), 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }

    // Cosmic Meter arc.
    g.save();
    g.lineCap = 'round';
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,255,255,0.12)';
    g.beginPath();
    g.arc(x, y, R * 2.3, Math.PI * 0.8, Math.PI * 2.2);
    g.stroke();
    if (this.meterShown > 0.005) {
      g.strokeStyle = fx.meter;
      g.beginPath();
      g.arc(x, y, R * 2.3, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * Math.min(1, this.meterShown)));
      g.stroke();
    }
    g.restore();

    // Aim pointer.
    if (this.phase === 'aim' && this.aim.valid) {
      g.save();
      g.translate(x, y);
      g.rotate(-this.aim.angle);
      g.fillStyle = th.ui.accent;
      g.globalAlpha = 0.9;
      g.beginPath();
      g.moveTo(R * 1.95, 0);
      g.lineTo(R * 1.45, -6);
      g.lineTo(R * 1.45, 6);
      g.closePath();
      g.fill();
      g.restore();
    }

    // Current orb (or the loaded powerup).
    const bob = Math.sin(this.t * 3) * 1.5;
    const swapK = this.swapAnim || 0;
    if (this.phase !== 'fly' && this.phase !== 'over' && this.phase !== 'frenzy') {
      if (this.loaded) {
        const pulse = 1 + Math.sin(this.t * 8) * 0.06;
        this.drawOrb({ kind: this.loaded, ang: -this.aim.angle }, x, y + bob, 1.1 * pulse);
      } else {
        this.drawOrb(this.current, x, y + bob, 1.1 - swapK * 0.3);
      }
    } else if (this.phase === 'fly' && !this.loaded && !this.advanced) {
      this.drawOrb(this.current, x, y, 0.6); // the orb a fired powerup hid
    } else if (this.phase === 'frenzy' && this.frenzyHeld) {
      this.drawOrb(this.frenzyHeld, x, y, 1.1 * U.easeOutBack(Math.min(1, (this.t - this.frenzyHeld.at) / 0.12)));
    }
    // Next orb.
    if (this.phase !== 'over' && this.phase !== 'frenzy') {
      let label = 'tap to swap';
      if (this.banked) {
        const k = 0.5 + 0.5 * Math.sin(this.t * 4);
        g.save();
        g.globalAlpha = 0.25 + 0.2 * k;
        g.fillStyle = '#9ff3ff';
        g.beginPath(); g.arc(this.nextX, this.nextY, R * 1.25, 0, Math.PI * 2); g.fill();
        g.restore();
        this.drawOrb({ kind: this.banked.id }, this.nextX, this.nextY, 0.85 + swapK * 0.2);
        label = 'banked · tap';
      } else {
        if (this.level.teachSwap && !this.swapped && this.phase === 'aim') {
          // The swap tutorial: the waiting orb glows until it is tapped.
          const k = 0.5 + 0.5 * Math.sin(this.t * 5);
          g.save();
          g.strokeStyle = this.theme.ui.foil || '#ffd98a';
          g.globalAlpha = 0.5 + 0.5 * k;
          g.lineWidth = 3;
          g.beginPath(); g.arc(this.nextX, this.nextY, R * (1.2 + 0.25 * k), 0, Math.PI * 2); g.stroke();
          g.restore();
        }
        this.drawOrb(this.waiting(), this.nextX, this.nextY, 0.78 + swapK * 0.2);
        if (this.loaded) label = 'tap to bank';
      }
      g.font = '700 10px Nunito, system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.fillText(label, this.nextX, this.nextY + R * 1.25);
    }
    // Casts left: a badge right of the launcher, throbbing red for the last three.
    const bx = x + 102, by = this.H - 42, low = this.shots <= 3;
    g.save();
    g.fillStyle = 'rgba(10,4,30,0.6)';
    g.strokeStyle = low ? th.ui.danger : 'rgba(255,255,255,0.28)';
    g.lineWidth = low ? 2.5 + Math.sin(this.t * 8) : 1.5;
    g.beginPath(); g.arc(bx, by, 19, 0, Math.PI * 2); g.fill(); g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 18px Nunito, system-ui, sans-serif';
    g.fillStyle = low ? th.ui.danger : '#ffffff';
    g.fillText(`${this.shots}`, bx, by + 1);
    g.font = '700 10px Nunito, system-ui, sans-serif';
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillText('casts left', bx, this.nextY + R * 1.25);
    // What the casts in hand pay if the sky is won (not ones bought to keep going).
    const spare = this.castsToSpare();
    if (spare > 0 && this.cashesIn() && ['aim', 'fly', 'settle'].includes(this.phase)) {
      const sx = bx + 58;
      g.font = '900 15px Nunito, system-ui, sans-serif';
      g.lineWidth = 3;
      g.strokeStyle = 'rgba(20,0,40,0.75)';
      g.strokeText(`+${U.fmtNum(spare * Scoring.CAST_LEFT)}`, sx, by - 4);
      g.fillStyle = th.ui.foil || th.ui.accent;
      g.fillText(`+${U.fmtNum(spare * Scoring.CAST_LEFT)}`, sx, by - 4);
      g.font = '700 10px Nunito, system-ui, sans-serif';
      g.fillStyle = 'rgba(255,255,255,0.6)';
      g.fillText('if you win', sx, by + 11);
    }
    // The combo sits above it while it lasts: the multiplier its casts pay,
    // hotter as it grows, gold at its peak, cracked after a miss.
    if ((this.combo >= 2 || (this.comboSlip && this.combo >= 1)) && this.phase !== 'over' && this.phase !== 'frenzy') {
      const max = this.combo >= Scoring.COMBO_MAX, slip = this.comboSlip;
      const heat = slip ? '#c9bfdc' : max ? '#ffd34d' : this.combo >= 4 ? '#ff5f7e' : this.combo >= 3 ? '#ff9a4d' : th.ui.accent;
      const k = 1 + this.comboAnim * 0.45;
      g.translate(bx, by - 44);
      g.scale(k, k);
      if (max && !slip) {
        g.globalAlpha = 0.35 + 0.2 * Math.sin(this.t * 5);
        g.fillStyle = '#ffd34d';
        g.beginPath(); g.arc(0, 2, 22, 0, Math.PI * 2); g.fill();
        g.globalAlpha = 1;
      }
      g.font = '900 19px Nunito, system-ui, sans-serif';
      g.lineWidth = 4;
      g.strokeStyle = 'rgba(20,0,40,0.75)';
      g.strokeText(`×${this.combo}`, 0, 0);
      g.fillStyle = heat;
      g.fillText(`×${this.combo}`, 0, 0);
      if (slip) {
        // A crack across it: one more miss and it breaks.
        g.strokeStyle = 'rgba(20,0,40,0.9)';
        g.lineWidth = 1.6;
        g.beginPath(); g.moveTo(-13, -9); g.lineTo(-4, -1); g.lineTo(1, -6); g.lineTo(12, 7); g.stroke();
      }
      g.font = '800 9px Nunito, system-ui, sans-serif';
      g.fillStyle = slip ? '#ffb38a' : 'rgba(255,255,255,0.75)';
      g.fillText(slip ? 'SLIPPING' : max ? 'MAX COMBO' : 'COMBO', 0, 15);
    }
    g.restore();
  }

  drawParticles() {
    const g = this.ctx;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      if (p.delay > 0) continue;
      if (p.type === 'spark') {
        g.globalAlpha = Math.max(0, p.life / p.max);
        g.fillStyle = p.color;
        this.sparkle(p.x, p.y, p.size * 1.4);
      } else if (p.type === 'drip') {
        // A drop of brew running off a cauldron.
        g.globalAlpha = Math.max(0, p.life / p.max);
        g.fillStyle = p.color;
        g.beginPath(); g.ellipse(p.x, p.y, p.size * 0.8, p.size * 1.3, 0, 0, Math.PI * 2); g.fill();
      } else if (p.type === 'ring') {
        const k = 1 - p.life / p.max;
        g.globalAlpha = 1 - k;
        g.strokeStyle = p.color;
        g.lineWidth = p.width * (1 - k) + 0.5;
        g.beginPath();
        g.arc(p.x, p.y, p.r0 + (p.r1 - p.r0) * U.easeOutCubic(k), 0, Math.PI * 2);
        g.stroke();
      } else if (p.type === 'pop') {
        // A white flash as an orb bursts.
        const k = 1 - p.life / p.max;
        g.globalAlpha = (1 - k) * 0.8;
        g.fillStyle = '#ffffff';
        g.beginPath();
        g.arc(p.x, p.y, GRID.R * (0.8 + 0.7 * k), 0, Math.PI * 2);
        g.fill();
      } else if (p.type === 'flash') {
        g.globalAlpha = (p.life / p.max) * 0.6;
        g.fillStyle = p.color;
        g.fillRect(0, 0, this.W, this.H);
      } else if (p.type === 'dust') {
        if (p.t < 0) continue;
        const k = U.easeOutCubic(Math.min(1, p.t));
        const x = U.lerp(p.x, p.tx, k) + Math.sin(k * Math.PI) * 40;
        const y = U.lerp(p.y, p.ty, k) - Math.sin(k * Math.PI) * 60;
        g.globalAlpha = 1 - k * 0.3;
        g.fillStyle = p.color;
        this.sparkle(x, y, 6);
      } else if (p.type === 'shoot') {
        // The trail behind a cast to spare (the orb is drawn below).
        const col = this.orbColor(p.o);
        for (let i = 1; i <= 3; i++) {
          const k = U.easeOutCubic(Math.max(0, Math.min(1, p.t - i * 0.05)));
          g.globalAlpha = 0.45 - i * 0.12;
          g.fillStyle = col;
          this.sparkle(U.lerp(p.x, p.tx, k), U.lerp(p.y, p.ty, k), 7 - i);
        }
      }
    }
    g.restore();
    // Shells and thorns breaking (drawn normally: they are solid pieces, not light).
    for (const p of this.parts) if (p.type === 'fx' && !(p.delay > 0)) this[p.fx](p.x, p.y, 1 - p.life / p.max, p);
    // Casts to spare in flight, as the orbs they are.
    for (const p of this.parts) {
      if (p.type !== 'shoot') continue;
      const k = U.easeOutCubic(Math.min(1, p.t));
      this.drawOrb(p.o, U.lerp(p.x, p.tx, k), U.lerp(p.y, p.ty, k), 1.1 - 0.2 * k);
    }
    // Freed spirits float up (drawn normally so emoji keep their colour).
    for (const p of this.parts) {
      if (p.type !== 'ghost' || p.delay > 0) continue;
      const k = p.life / p.max;
      this.drawOrb({ kind: 'spirit', ph: p.ph }, p.x, p.y, 1 + (1 - k) * 0.4, Math.min(1, k * 1.5));
    }
  }

  drawBanner() {
    const b = this.banner, g = this.ctx;
    const k = b.t / b.life;
    const appear = U.easeOutBack(Math.min(1, b.t / 0.3));
    const alpha = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
    const size = 30 + b.tier * 6;
    g.save();
    g.translate(this.W / 2, this.H * 0.42 - k * 20);
    g.scale(appear, appear);
    g.rotate(Math.sin(b.t * 6) * 0.02);
    g.globalAlpha = Math.max(0, alpha);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${size}px "Cinzel Decorative", Cinzel, Georgia, serif`;
    // A hard dark drop and outline, then the colour: no glow.
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(15,0,35,0.9)';
    g.lineWidth = 7;
    const colors = Icons.colors(this.theme.ui);
    Icons.text(g, b.text, 0, 4, size, { colors, stroke: true, fill: false });
    g.fillStyle = b.color;
    Icons.text(g, b.text, 0, 0, size, { colors, stroke: true });
    g.restore();
  }
}
