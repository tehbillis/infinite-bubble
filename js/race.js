'use strict';
// The Star Race: weekly boards shared with groups of friends and with
// everyone who races. Three races run each week (Monday to Sunday by the
// phone's clock):
//   Stars       new Star Map stars won this week, for effort
//   Weekly Sky  one Star Forge level, the same for everyone; best score wins
//   Together    each group frees familiars towards a shared grand goal, with
//               rewards on the way, the grand one at the goal, and a smaller
//               one at each step past it
// A fourth board, all time, shows how far along the Star Map each racer is.
// A small server keeps the boards: see server/ in this repository.
//
// The game never waits for the race and never needs it. With no server
// address below, or while the server can't be reached, nothing about the
// race is shown and the game plays as it always has. Each player's week is
// counted on the device all along and sent whenever the server answers.
//
// Tuning data (js/tuning.js) goes to the same server; the race card tells it
// which anonymous player is this racer, so their records carry the name.

const RACE = {
  // The server (server/ in this repository). Empty: no race.
  API: 'https://infinitebubbleapi.williamgreen.dev/',
  // Only the published game uses it, so test runs and local copies never add
  // to the real boards or tuning data. Both addresses share one server, so
  // players race together and their numbers add up wherever they play. The
  // name is how tuning data tells the two apart. A test can point the game at
  // a server of its own with window.IB_RACE_API (or '' for none).
  HOMES: {
    'https://tehbillis.github.io': 'github_pages',
    'https://infinitebubble.williamgreen.dev': 'williamgreen_dev',
  },
  TIMEOUT_MS: 6000,
  RECHECK_MS: 2 * 60 * 1000, // after the server didn't answer, try again this much later
  FRESH_MS: 60 * 1000, // boards fetched this recently are shown as they are
  SKY_DIFFICULTY: 'mystic',
  // Together: the grand goal is this many familiars per member in a group of
  // two (a regular player frees about 70 a week), and each member past two
  // adds GROWTH to every member's share, so a bigger group works harder each.
  // A group of one counts as two.
  TOGETHER_PER: 175,
  TOGETHER_GROWTH: 0.1,
  // The rewards on the way, at a share of the grand goal: dust first, then a
  // powerup, an Astral Chest, and the grand reward (a Grand Astral Chest and more).
  TOGETHER_LADDER: [
    { at: 0.1, stardust: 15 },
    { at: 0.25, stardust: 30 },
    { at: 0.45, stardust: 40, powerups: 1 },
    { at: 0.7, chest: 1 },
    { at: 1, chest: 3, stardust: 120, grand: true },
  ],
  // Past the grand goal: a smaller reward each step, and each step longer
  // than the last (a share of the grand goal: FIRST, then GROW more each time).
  TOGETHER_ENCORE: { first: 0.25, grow: 0.05, stardust: 35 },
  NAME_MAX: 16,
  GROUP_NAME_MAX: 24,
};

class RaceError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const Race = {
  state: 'off', // off (no server set) | checking | online | offline
  checkedAt: 0,
  checking: false,
  sending: false,
  listeners: [],
  cache: {}, // per player id: { groups, board, groupsAt, boardAt }
  claims: {}, // per player id: a race pass being claimed (see claim)

  api() {
    if (typeof window === 'undefined') return '';
    if (window.IB_RACE_API !== undefined) return window.IB_RACE_API;
    return this.site() ? RACE.API : '';
  },
  // Which published copy of the game this is ('' for any other).
  site() {
    return (typeof location !== 'undefined' && Object.hasOwn(RACE.HOMES, location.origin)) ? RACE.HOMES[location.origin] : '';
  },
  available() { return this.state === 'online'; },
  joined(p) { return !!(p && p.race && p.race.id && p.race.key); },

  // ---- The week ----
  // The ISO week ('2026-W49') holding this date on the phone's calendar.
  weekKey(date = new Date()) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // its Thursday decides the year
    const year = d.getUTCFullYear();
    const week = Math.ceil(((d - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
    return `${year}-W${String(week).padStart(2, '0')}`;
  },
  // Whole days left after today: 0 on Sunday, the last day.
  daysLeft(date = new Date()) { return 7 - (date.getDay() || 7); },
  endsText(date = new Date()) {
    const n = this.daysLeft(date);
    return n === 0 ? 'ends tonight' : n === 1 ? 'ends tomorrow' : `${n + 1} days left`;
  },
  weekNumber(week) { return Number(week.slice(6)); },

  // The Weekly Sky: one Star Forge level a week, worked out from the week
  // itself, so every phone builds the same one without asking anyone.
  skyCode(week) { return Levels.randomCode(U.rng(U.hash('weekly-sky-' + week))); },
  skyOpts(week = this.weekKey()) {
    return { difficulty: RACE.SKY_DIFFICULTY, layout: 'any', objective: 'any', code: this.skyCode(week) };
  },
  isSky(opts, week = this.weekKey()) {
    const s = this.skyOpts(week);
    return !!opts && opts.code === s.code && opts.difficulty === s.difficulty && opts.layout === s.layout && opts.objective === s.objective;
  },

  // ---- Counting, on the device ----
  // The player's race record, started afresh each week.
  ensure(p, now = new Date()) {
    p.race ??= { id: null, key: null, global: true, sent: null };
    const week = this.weekKey(now);
    if (p.race.week !== week) Object.assign(p.race, { week, stars: 0, wins: 0, freed: 0, sky: 0 });
    return p.race;
  },
  count(p, { stars = 0, wins = 0, freed = 0, sky = 0 } = {}, now = new Date()) {
    const r = this.ensure(p, now);
    r.stars += Math.max(0, stars);
    r.wins += Math.max(0, wins);
    r.freed += Math.max(0, freed);
    r.sky = Math.max(r.sky, sky || 0);
  },
  // Names on the boards: letters, digits, spaces and . ' - (as the server allows).
  cleanName(name, max = RACE.NAME_MAX, fallback = 'Stargazer') {
    const s = String(name || '').replace(/[^\p{L}\p{N} .'-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max).trim();
    return s || fallback;
  },
  card(p, now = new Date()) {
    const r = this.ensure(p, now);
    return {
      week: r.week, stars: r.stars, wins: r.wins, freed: r.freed, sky: r.sky,
      level: p.unlocked, total: Store.totalStars(p),
      name: this.cleanName(p.name), sign: p.sign, global: r.global !== false,
      anon: Tuning.enabled() ? Tuning.id(p) : '', // links this racer's tuning data to their name
    };
  },

  // ---- Talking to the server ----
  async call(route, body = {}, p = null) {
    const base = this.api();
    if (!base) throw new RaceError('off');
    const url = `${base}${base.includes('?') ? '&' : '?'}r=${route}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), RACE.TIMEOUT_MS);
    let res, data;
    try {
      // Sent as text/plain: a "simple" request, so no preflight call first.
      res = await fetch(url, {
        method: 'POST', body: JSON.stringify(p ? { ...body, id: p.race.id, key: p.race.key } : body),
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, signal: ctrl.signal, cache: 'no-store', credentials: 'omit',
      });
      data = await res.json();
    } catch {
      this.setState('offline');
      throw new RaceError('offline');
    } finally {
      clearTimeout(timer);
    }
    if (!data || typeof data !== 'object') { this.setState('offline'); throw new RaceError('offline'); }
    if (!data.ok) {
      if (res.status >= 500) { this.setState('offline'); throw new RaceError('offline', res.status); }
      if (res.status === 401 && p) this.forgetLocally(p, data.error === 'moved'); // the server no longer knows this player here
      this.setState('online');
      throw new RaceError(data.error || 'error', res.status);
    }
    this.setState('online');
    return data;
  },

  setState(s) {
    if (this.state === s) return;
    this.state = s;
    for (const f of this.listeners) {
      try { f(s); } catch (e) { console.error(e); }
    }
  },
  onChange(f) { this.listeners.push(f); },

  // Ask the server whether it's there. Quietly: no answer just keeps the race hidden.
  async check(force = false) {
    if (!this.api()) { this.state = 'off'; return; }
    if (this.checking) return;
    const since = Date.now() - this.checkedAt;
    if (!force && this.state === 'online' && since < 10 * 60 * 1000) return;
    if (!force && this.state === 'offline' && since < RACE.RECHECK_MS) return;
    this.checking = true;
    this.checkedAt = Date.now();
    if (this.state === 'off') this.state = 'checking';
    try { await this.call('ping'); } catch { /* stays hidden */ } finally { this.checking = false; }
  },

  start() {
    if (!this.api()) return;
    this.check(true);
    if (typeof window === 'undefined') return;
    window.addEventListener('online', () => this.check(true));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.check(); });
  },

  // Send this week's card if it changed since the server last took it.
  async sync(p) {
    if (!this.available() || !this.joined(p) || this.sending) return false;
    this.sending = true;
    try {
      const card = this.card(p);
      const json = JSON.stringify(card);
      if (p.race.sent !== json) {
        await this.call('card', card, p);
        p.race.sent = json;
        Store.save();
      }
      return true;
    } catch {
      return false;
    } finally {
      this.sending = false;
    }
  },

  async join(p, { global = true } = {}) {
    const r = this.ensure(p);
    const d = await this.call('join', { name: this.cleanName(p.name), sign: p.sign, global });
    Object.assign(r, { id: d.id, key: d.key, global, sent: null });
    delete r.move; // a race pass not yet claimed stays with the racer it came from
    delete r.moved;
    Store.save();
    await this.sync(p);
  },

  // Leave the race: the server deletes this player's rows and the groups they own.
  async leave(p) {
    await this.call('forget', {}, p);
    this.forgetLocally(p);
  },
  // moved: the place went to another device with an export (claim), so the
  // race screens can say where it went.
  forgetLocally(p, moved = false) {
    if (!p.race) return;
    Object.assign(p.race, { id: null, key: null, sent: null });
    if (moved) p.race.moved = true;
    delete this.cache[p.id];
    Store.save();
  },

  // ---- Moving to another device (js/transfer.js) ----
  // An export carries a race pass from the server, and the device that
  // imports it claims the race place with a key it makes itself: the same
  // racer, with their groups and their week. The old device's key stops
  // working there and then, and its next call hears 'moved'. A pass waits
  // in p.race.move ({ id, pass }) until the race can be reached.
  moving(p) { return !!(p && p.race && p.race.move && !this.joined(p)); },
  // { pass, days }: a new pass ends the last one, so only the newest export carries the place.
  pass(p) { return this.call('pass', {}, p); },
  newKey() { return Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join(''); },
  // 'moved' (racing here now), 'later' (no answer: the pass waits), or the
  // server's reason it can't come (pass_used, pass_expired, pass_gone, …).
  // One claim at a time for each player: everyone asking gets the same answer.
  claim(p) {
    if (!this.moving(p)) return Promise.resolve(this.joined(p) ? 'moved' : 'none');
    return (this.claims[p.id] ??= this.claimNow(p).finally(() => { delete this.claims[p.id]; }));
  },
  async claimNow(p) {
    const r = this.ensure(p);
    const m = r.move;
    // The key is kept before asking: if the answer is lost on the way, asking
    // again with the same key still works, and the place isn't stranded.
    if (!m.key) { m.key = this.newKey(); Store.save(); }
    let d;
    try {
      d = await this.call('pass_claim', { id: m.id, pass: m.pass, key: m.key, week: r.week });
    } catch (e) {
      if (['off', 'offline', 'slow_down'].includes(e.code)) return 'later';
      delete r.move;
      Store.save();
      return e.code;
    }
    // The old device may have added to the week since the export.
    for (const k of ['stars', 'wins', 'freed', 'sky']) r[k] = Math.max(r[k] || 0, (d.card && d.card[k]) || 0);
    Object.assign(r, { id: m.id, key: m.key, sent: null });
    delete r.move;
    delete r.moved;
    delete this.cache[p.id];
    Store.save();
    this.sync(p);
    return 'moved';
  },

  async setGlobal(p, on) {
    this.ensure(p).global = on;
    Store.save();
    await this.sync(p);
  },

  // ---- Boards ----
  remember(p, k, v) {
    const c = (this.cache[p.id] ??= {});
    c[k] = v;
    c[k + 'At'] = Date.now();
    return v;
  },
  cached(p, k) { return (p && this.cache[p.id] && this.cache[p.id][k]) || null; },
  fresh(p, k) { return !!this.cached(p, k) && Date.now() - this.cache[p.id][k + 'At'] < RACE.FRESH_MS; },

  async groups(p) {
    await this.sync(p);
    const d = await this.call('groups', { week: this.ensure(p).week }, p);
    return this.remember(p, 'groups', d.groups);
  },
  async board(p) {
    await this.sync(p);
    const d = await this.call('board', { week: this.ensure(p).week }, p);
    return this.remember(p, 'board', d.board);
  },

  // ---- Groups ----
  // Each change answers with the player's groups as they now stand.
  async groupCall(p, route, body = {}) {
    const d = await this.call(route, { ...body, week: this.ensure(p).week }, p);
    this.remember(p, 'groups', d.groups);
    return d;
  },
  peek(code) { return this.call('group_peek', { code }).then(d => d.group); },
  createGroup(p, name, membersCanShare) { return this.groupCall(p, 'group_create', { name: this.cleanName(name, RACE.GROUP_NAME_MAX, ''), membersCanShare }); },
  joinGroup(p, code) { return this.groupCall(p, 'group_join', { code }); },
  leaveGroup(p, group) { return this.groupCall(p, 'group_leave', { group }); },
  removeMember(p, group, racer) { return this.groupCall(p, 'group_remove', { group, racer }); },
  setSharing(p, group, membersCanShare) { return this.groupCall(p, 'group_settings', { group, membersCanShare }); },
  newCode(p, group) { return this.groupCall(p, 'group_code', { group }); },
  deleteGroup(p, group) { return this.groupCall(p, 'group_delete', { group }); },

  // ---- Invites ----
  // An invite is the game's own address with #join=CODE on the end.
  inviteUrl(code) { return `${location.origin}${location.pathname}#join=${code}`; },
  normalCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); },
  validCode(s) { return /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/.test(s); },
  // Take an invite code off the address (once), so a reload doesn't repeat it.
  readInvite() {
    if (typeof location === 'undefined') return null;
    const m = /[#&]join=([A-Za-z0-9]{6})/.exec(location.hash);
    if (!m) return null;
    history.replaceState(null, '', location.pathname + location.search);
    return this.normalCode(m[1]);
  },

  // ---- Reading a group ----
  // The members ranked on one race: 'stars', 'sky' or 'level'.
  ranked(members, by) {
    return [...members].sort((a, b) => b[by] - a[by] || a.id - b.id);
  },
  // Last week's winners: the most stars, the best Weekly Sky (none if nobody played).
  crowns(members) {
    const top = k => members.reduce((best, m) => (m[k] > (best ? best[k] : 0) ? m : best), null);
    return { stars: top('lastStars'), sky: top('lastSky') };
  },
  // ---- Together ----
  // The grand goal for a group of n.
  togetherGoal(n) {
    const m = Math.max(2, n);
    return Math.round((RACE.TOGETHER_PER * m * (1 + RACE.TOGETHER_GROWTH * (m - 2))) / 25) * 25;
  },
  // Step k of the ladder (0-based), past the grand goal as far as needed:
  // { n, at (familiars), stardust, powerups, chest, grand, encore }.
  togetherStep(goal, k) {
    const L = RACE.TOGETHER_LADDER, E = RACE.TOGETHER_ENCORE;
    const at5 = x => Math.max(5, Math.round(x / 5) * 5);
    if (k < L.length) return { ...L[k], n: k + 1, at: at5(goal * L[k].at) };
    const j = k - L.length + 1; // the jth step past the goal
    const share = 1 + j * E.first + (E.grow * j * (j - 1)) / 2;
    return { n: k + 1, at: at5(goal * share), stardust: E.stardust, encore: true };
  },
  // A group's week: its familiars, the grand goal, the ladder's steps on the
  // way, how many steps it has reached, and the next one.
  together(group) {
    const freed = group.members.reduce((s, m) => s + m.freed, 0);
    const goal = this.togetherGoal(group.members.length);
    const steps = RACE.TOGETHER_LADDER.map((_, k) => this.togetherStep(goal, k));
    let reached = 0;
    while (this.togetherStep(goal, reached).at <= freed) reached++;
    return { freed, goal, steps, reached, done: freed >= goal, next: this.togetherStep(goal, reached) };
  },
  // The player's best group this week (the most steps reached).
  togetherBest(groups) {
    let best = null;
    for (const g of groups) {
      const t = this.together(g);
      if (!best || t.reached > best.t.reached) best = { g, t };
    }
    return best;
  },
  // Steps already claimed this week. Each player claims once a week, from
  // their best group. (A chest claimed before the ladder counts as its first three.)
  togetherClaimed(p) {
    const r = this.ensure(p);
    if (r.togetherWeek === r.week) return r.together;
    return r.chestWeek === r.week ? 3 : 0;
  },
  // The steps waiting to be claimed.
  togetherPending(p, groups = this.cached(p, 'groups') || []) {
    const best = this.joined(p) && this.togetherBest(groups);
    if (!best) return [];
    const out = [];
    for (let k = this.togetherClaimed(p); k < best.t.reached; k++) out.push(this.togetherStep(best.t.goal, k));
    return out;
  },
  chestReady(p, groups) { return this.togetherPending(p, groups).length > 0; },
  // Claim what is waiting; returns the steps claimed (none if nothing was).
  claimTogether(p, groups = this.cached(p, 'groups') || []) {
    const steps = this.togetherPending(p, groups);
    if (!steps.length) return [];
    const r = this.ensure(p);
    r.togetherWeek = r.week;
    r.together = steps[steps.length - 1].n;
    Store.save();
    return steps;
  },

  // Where this player stands in a group's star race, for the home screen.
  standing(group, by = 'stars') {
    const list = this.ranked(group.members, by);
    const i = list.findIndex(m => m.you);
    if (i < 0) return null;
    const me = list[i];
    return { place: i + 1, of: list.length, me, ahead: i > 0 ? list[i - 1] : null, gap: i > 0 ? list[i - 1][by] - me[by] : 0, next: list[i + 1] || null };
  },
};

if (typeof module !== 'undefined') module.exports = { Race, RACE, RaceError };
