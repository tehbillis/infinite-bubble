'use strict';
// Tuning data: how the game really plays, so it can be balanced and fixed.
// Collected on the phone and sent to the race server (server/) whenever it
// answers. Anonymous: each player on a phone gets a random id that says
// nothing about them. If that player joins the Star Race, the server links
// the id to their race name; leaving the race takes the name off again and
// the numbers stay.
//
//   attempts   each attempt at a level: won, lost or quit (attemptRecord)
//   counts     per player and day: stardust earned and spent, by source, and
//              the parts of the game used (screens, powerups, fortunes...)
//   snapshots  each player's progress: level, stars, stardust, powerups held
//   errors     script errors, with where they happened
//
// It's on unless turned off in Settings, for the whole phone. While off,
// nothing is collected and anything waiting is dropped. It never holds up
// the game: with no server, records wait on the phone, up to a limit.

const TUNING = {
  VERSION: 'v14', // this release: keep in step with CACHE in sw.js (a test checks)
  KEY: 'infinite-bubble-tuning',
  KEPT: { attempts: 300, counts: 1500, errors: 30 }, // waiting on the phone; past this the oldest go
  BATCH: { attempts: 40, counts: 150, errors: 10, snapshots: 8 }, // sent in one call
  SEND_GAP_MS: 60 * 1000, // at most one send a minute, unless asked to hurry
  EVERY_MS: 3 * 60 * 1000, // and a look for anything waiting this often
};

const Tuning = {
  data: null,
  sending: false,
  sentAt: 0,
  saveTimer: null,
  context: null, // set by the UI: () => ({ screen, player }), for error reports

  // ---- Its own storage, apart from players' saves ----
  load() {
    if (this.data) return this.data;
    let d;
    try { d = JSON.parse(globalThis.localStorage?.getItem(TUNING.KEY) || 'null'); } catch { d = null; }
    d = d && typeof d === 'object' ? d : {};
    this.data = {
      on: d.on !== false, ids: d.ids || {}, attempts: d.attempts || [], counts: d.counts || {},
      snapshots: d.snapshots || {}, errors: d.errors || [],
    };
    return this.data;
  },
  save(now = false) {
    if (!globalThis.localStorage) return;
    clearTimeout(this.saveTimer);
    const write = () => {
      try { localStorage.setItem(TUNING.KEY, JSON.stringify(this.data)); } catch { /* storage full: next time */ }
    };
    if (now) write();
    else this.saveTimer = setTimeout(write, 500);
  },

  enabled() { return this.load().on; },
  setEnabled(on) {
    const d = this.load();
    d.on = !!on;
    if (!on) Object.assign(d, { attempts: [], counts: {}, snapshots: {}, errors: [] });
    this.save(true);
  },

  randomId(n) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let s = '';
    for (let i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  },
  // This player's anonymous id, made the first time it's needed.
  id(p) {
    const d = this.load();
    if (!d.ids[p.id]) { d.ids[p.id] = this.randomId(16); this.save(); }
    return d.ids[p.id];
  },
  // A player deleted from the phone: their id goes. What was sent stays, anonymous.
  forget(p) {
    delete this.load().ids[p.id];
    this.save();
  },

  // ---- Attempts at levels ----
  // A lost level can be continued and end again, so a record carries its
  // attempt's key and the later one replaces it, here or on the server.
  attemptKey() { return this.randomId(10); },
  // attempt: { key, replay } from the level's start; cur: App.current; level:
  // the level played; result: the game's end-of-level result (or, for a quit,
  // its stats so far).
  attemptRecord(attempt, cur, level, result, ended = null, now = new Date()) {
    const won = !!result.won, forge = cur.mode === 'forge';
    return {
      k: attempt.key, at: now.getTime(), tz: now.getTimezoneOffset(), v: TUNING.VERSION,
      mode: cur.mode, level: forge ? 0 : cur.n, code: forge ? level.code : '', difficulty: forge ? level.difficulty : '',
      layout: level.layout, objective: level.objective,
      ended: ended || (won ? 'won' : result.reason || 'lost'), replay: !!attempt.replay,
      stars: won ? result.stars || 0 : 0, score: result.score || 0,
      allowed: result.castsAllowed || 0, used: result.castsSpent || 0, left: result.castsLeft || 0,
      orbsLeft: won ? 0 : result.orbsLeft || 0, familiarsLeft: won ? 0 : result.spiritsLeft || 0,
      continues: result.continues || 0, powerups: result.powerupsUsed || 0, secs: result.playSecs || 0,
      bestCombo: result.bestCombo || 0, skillShots: result.skillShots || 0, // from v14
    };
  },
  recordAttempt(p, record) {
    if (!p || !this.enabled()) return false;
    const q = this.load().attempts;
    const r = { ...record, a: this.id(p) };
    const i = q.findIndex(x => x.k === r.k);
    if (i >= 0) q[i] = r;
    else q.push(r);
    if (q.length > TUNING.KEPT.attempts) q.splice(0, q.length - TUNING.KEPT.attempts);
    this.save();
    return true;
  },

  // ---- Daily counts ----
  // kind: 'earn' or 'spend' (stardust, what = where from or what for), or
  // 'use' (what = a part of the game; amount = 1). Each day's totals are sent
  // whole, so sending one twice changes nothing.
  count(p, kind, what, amount = 1, now = new Date()) {
    if (!p || !this.enabled() || !(amount > 0)) return;
    const d = this.load();
    const a = this.id(p), day = U.todayKey(now);
    const k = `${a}|${day}|${kind}|${what}`;
    const c = (d.counts[k] ??= { a, day, kind, what, total: 0, times: 0 });
    c.total += Math.round(amount);
    c.times++;
    c.dirty = true;
    const keys = Object.keys(d.counts);
    if (keys.length > TUNING.KEPT.counts) {
      keys.sort((x, y) => (d.counts[x].day < d.counts[y].day ? -1 : 1));
      for (const old of keys.slice(0, keys.length - TUNING.KEPT.counts)) delete d.counts[old];
    }
    this.save();
  },
  use(p, what) { this.count(p, 'use', what); },

  // ---- Progress ----
  snapshot(p) {
    if (!p || !this.enabled()) return;
    const a = this.id(p);
    this.load().snapshots[a] = {
      a, level: p.unlocked || 1, stars: Store.totalStars(p), dust: p.stardust || 0,
      powerups: Object.values(p.powerups || {}).reduce((s, n) => s + (n || 0), 0),
      device: this.device(), installed: this.installed(), v: TUNING.VERSION,
    };
    this.save();
  },
  // A rough description of the phone: system, browser and size, e.g. 'Android · Chrome 131 · phone'.
  device() {
    if (typeof navigator === 'undefined') return '';
    const ua = navigator.userAgent || '';
    const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows'
      : /Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'other';
    const browsers = [['SamsungBrowser', 'Samsung'], ['Edg', 'Edge'], ['OPR', 'Opera'], ['Firefox', 'Firefox'], ['FxiOS', 'Firefox'],
      ['CriOS', 'Chrome'], ['Chrome', 'Chrome'], ['Version', 'Safari']];
    let browser = 'other';
    for (const [tag, name] of browsers) {
      const m = new RegExp(`${tag}/(\\d+)`).exec(ua);
      if (m) { browser = `${name} ${m[1]}`; break; }
    }
    const short = typeof screen !== 'undefined' ? Math.min(screen.width, screen.height) : 0;
    const size = !short ? '' : short < 600 ? ' · phone' : short < 1000 ? ' · tablet' : ' · desktop';
    return `${os} · ${browser}${size}`.slice(0, 40);
  },
  installed() {
    if (typeof window === 'undefined') return false;
    return !!(window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone);
  },

  // ---- Errors ----
  // Kept once per message and place, with how many times it happened.
  error({ msg, src = '', stack = '' }) {
    if (!this.enabled()) return;
    const d = this.load();
    const message = String(msg || 'Error').replace(/\s+/g, ' ').trim().slice(0, 300);
    const source = this.tidyPath(String(src)).slice(0, 200);
    const same = d.errors.find(x => x.msg === message && x.src === source);
    if (same) same.n++;
    else if (d.errors.length < TUNING.KEPT.errors) {
      let ctx = {};
      try { ctx = this.context?.() || {}; } catch { /* the error may be in there too */ }
      d.errors.push({
        msg: message, src: source, stack: this.tidyPath(String(stack || '')).slice(0, 1500), n: 1,
        screen: String(ctx.screen || ''), a: ctx.player ? this.id(ctx.player) : '', device: this.device(), v: TUNING.VERSION,
      });
    }
    this.save(true);
  },
  // Paths relative to the game ('js/game.js:120:7'), not the whole address.
  tidyPath(s) {
    if (typeof location === 'undefined') return s;
    return s.split(location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '')).join('');
  },

  // ---- Sending ----
  // Send what's waiting, if the race server is there. Never throws.
  async send({ hurry = false } = {}) {
    const d = this.load();
    if (!d.on || this.sending || !Race.available()) return false;
    if (!hurry && Date.now() - this.sentAt < TUNING.SEND_GAP_MS) return false;
    const attempts = d.attempts.slice(0, TUNING.BATCH.attempts);
    const counts = Object.entries(d.counts).filter(([, c]) => c.dirty).slice(0, TUNING.BATCH.counts)
      .map(([k, c]) => [k, { a: c.a, day: c.day, kind: c.kind, what: c.what, total: c.total, times: c.times }]);
    const errors = d.errors.slice(0, TUNING.BATCH.errors).map(e => [e, e.n]);
    const snapshots = Object.values(d.snapshots).slice(0, TUNING.BATCH.snapshots);
    if (!attempts.length && !counts.length && !errors.length && !snapshots.length) return true;
    this.sending = true;
    this.sentAt = Date.now();
    try {
      await Race.call('tune', { attempts, counts: counts.map(([, c]) => c), errors: errors.map(([e]) => e), snapshots });
    } catch (e) {
      // Unreachable, or busy: everything waits. Refused outright: this batch
      // goes, rather than being offered forever (single bad records are just
      // skipped by the server).
      if (e.code === 'offline' || e.status !== 400) { this.sending = false; return false; }
    }
    this.sending = false;
    // Take off what went; anything changed meanwhile goes next time.
    d.attempts = d.attempts.filter(x => !attempts.includes(x));
    for (const [k, sent] of counts) if (d.counts[k] && d.counts[k].total === sent.total && d.counts[k].times === sent.times) d.counts[k].dirty = false;
    const today = U.todayKey();
    for (const [k, c] of Object.entries(d.counts)) if (!c.dirty && c.day < today) delete d.counts[k];
    for (const [e, n] of errors) e.n -= n;
    d.errors = d.errors.filter(e => e.n > 0);
    for (const s of snapshots) if (d.snapshots[s.a] === s) delete d.snapshots[s.a];
    this.save();
    return true;
  },

  // Look for anything waiting now and then, and keep the queue safe when
  // the game goes to the background.
  start() {
    if (typeof window === 'undefined') return;
    setInterval(() => this.send(), TUNING.EVERY_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.save(true); this.send({ hurry: true }); }
    });
  },
};

// Script errors anywhere in the game, from here on.
if (typeof window !== 'undefined') {
  window.addEventListener('error', e => {
    if (!e.message) return; // a file that didn't load: no script error
    Tuning.error({ msg: e.message, src: `${e.filename || ''}:${e.lineno || 0}:${e.colno || 0}`, stack: e.error?.stack });
  });
  window.addEventListener('unhandledrejection', e => {
    const r = e.reason;
    Tuning.error({ msg: `Unhandled: ${r?.message || String(r)}`, src: '', stack: r?.stack });
  });
}

if (typeof module !== 'undefined') module.exports = { Tuning, TUNING };
