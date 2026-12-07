'use strict';
// The Star Race: weekly boards shared with groups of friends and with
// everyone who races. Three races run each week (Monday to Sunday by the
// phone's clock):
//   Stars       new Star Map stars won this week, for effort
//   Weekly Sky  one Star Forge level, the same for everyone; best score wins
//   Together    each group frees familiars towards a shared goal, and when it
//               gets there everyone in it opens a Star Chest
// A fourth board, all time, shows how far along the Star Map each racer is.
// A small server keeps the boards: see server/ in this repository.
//
// The game never waits for the race and never needs it. With no server
// address below, or while the server can't be reached, nothing about the
// race is shown and the game plays as it always has. Each player's week is
// counted on the device all along and sent whenever the server answers.
//
// Racers' phones also send a record of each attempt at a level (casts used
// and left, how it ended, and so on), to see how hard the levels really
// play: see "Level records" below and the plays table in server/schema.sql.

const RACE = {
  // The server's address, such as 'https://race.example.com/'. Empty: no race.
  API: '',
  TIMEOUT_MS: 6000,
  RECHECK_MS: 2 * 60 * 1000, // after the server didn't answer, try again this much later
  FRESH_MS: 60 * 1000, // boards fetched this recently are shown as they are
  SKY_DIFFICULTY: 'mystic',
  TOGETHER_PER: 75, // familiars per member in a group's weekly goal (at least two members' worth)
  NAME_MAX: 16,
  GROUP_NAME_MAX: 24,
  PLAYS_KEPT: 300, // level records waiting on the phone; past this the oldest go
  PLAYS_BATCH: 40, // level records sent in one call (the server takes up to 50)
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

  // A test may point the game at its own server with window.IB_RACE_API.
  api() { return (typeof window !== 'undefined' && window.IB_RACE_API) || RACE.API; },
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
      if (res.status === 401 && p) this.forgetLocally(p); // the server no longer knows this player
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

  // Send this week's card if it changed since the server last took it, then
  // any level records waiting.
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
      await this.sendPlays(p);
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
    Store.save();
    await this.sync(p);
  },

  // Leave the race: the server deletes this player's rows and the groups they own.
  async leave(p) {
    await this.call('forget', {}, p);
    this.forgetLocally(p);
  },
  forgetLocally(p) {
    if (!p.race) return;
    Object.assign(p.race, { id: null, key: null, sent: null, plays: [] });
    delete this.cache[p.id];
    Store.save();
  },

  async setGlobal(p, on) {
    this.ensure(p).global = on;
    Store.save();
    await this.sync(p);
  },

  // ---- Level records, for balancing the levels ----
  // Each attempt at a level is one record: won, lost or quit. A lost level
  // can be continued and end again, so a record carries its attempt's key and
  // the later one replaces it, here or on the server if it went already.
  // Only racers' attempts are kept: joining is when a player agrees to send
  // anything, and leaving deletes their records with the rest.
  playKey() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let k = '';
    for (let i = 0; i < 10; i++) k += chars[Math.floor(Math.random() * chars.length)];
    return k;
  },
  // attempt: { key, replay } from the level's start; cur: App.current; level:
  // the level played; result: the game's end-of-level result (or, for a quit,
  // its stats so far).
  playRecord(attempt, cur, level, result, ended = null, now = new Date()) {
    const won = !!result.won, forge = cur.mode === 'forge';
    return {
      k: attempt.key, at: now.getTime(), tz: now.getTimezoneOffset(),
      mode: cur.mode, level: forge ? 0 : cur.n, code: forge ? level.code : '', difficulty: forge ? level.difficulty : '',
      layout: level.layout, objective: level.objective,
      ended: ended || (won ? 'won' : result.reason || 'lost'), replay: !!attempt.replay,
      stars: won ? result.stars || 0 : 0, score: result.score || 0,
      allowed: result.castsAllowed || 0, used: result.castsSpent || 0, left: result.castsLeft || 0,
      orbsLeft: won ? 0 : result.orbsLeft || 0, familiarsLeft: won ? 0 : result.spiritsLeft || 0,
      continues: result.continues || 0, powerups: result.powerupsUsed || 0, secs: result.playSecs || 0,
    };
  },
  recordPlay(p, record) {
    if (!this.joined(p)) return false;
    const q = (p.race.plays ??= []);
    const i = q.findIndex(x => x.k === record.k);
    if (i >= 0) q[i] = record;
    else q.push(record);
    if (q.length > RACE.PLAYS_KEPT) q.splice(0, q.length - RACE.PLAYS_KEPT);
    return true;
  },
  async sendPlays(p) {
    const batch = (p.race.plays || []).slice(0, RACE.PLAYS_BATCH);
    if (!batch.length) return;
    try {
      await this.call('plays', { plays: batch }, p);
    } catch (e) {
      // Refused outright (not just unreachable): let them go rather than
      // offer them forever. Single bad records are skipped by the server.
      if (e.code === 'offline' || e.status !== 400) throw e;
    }
    // Only what went is taken off: a record replaced meanwhile goes next time.
    p.race.plays = (p.race.plays || []).filter(x => !batch.includes(x));
    Store.save();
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
  // The Together race: a group's familiars this week against its goal.
  together(group) {
    const freed = group.members.reduce((s, m) => s + m.freed, 0);
    const goal = RACE.TOGETHER_PER * Math.max(2, group.members.length);
    return { freed, goal, done: freed >= goal };
  },
  // One Together chest a week, however many groups reach their goal.
  chestClaimed(p) { return p.race?.chestWeek === this.ensure(p).week; },
  chestReady(p, groups = this.cached(p, 'groups') || []) {
    return this.joined(p) && !this.chestClaimed(p) && groups.some(g => this.together(g).done);
  },
  claimChest(p) {
    if (!this.chestReady(p)) return false;
    p.race.chestWeek = p.race.week;
    Store.save();
    return true;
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
