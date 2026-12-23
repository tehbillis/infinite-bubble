'use strict';
// Moving a player to another phone or browser. There's no login (see
// js/storage.js), so a player travels as their save: a code to copy and
// paste, or a file. An export is a copy, and the player stays here too.
//
// A code looks like IBP1.d.<data>.<check>:
//   IBP1   Infinite Bubble Player, format 1. A later format is turned away
//          with "update the game first": this copy can't know its shape.
//   d      the save is squeezed (deflate-raw), so the code is short enough
//          to paste into a message; j where the browser can't squeeze it
//   data   the save as JSON, its levels packed (packLevels), in base64url,
//          which survives chat apps and notes
//   check  a hash of everything before it, so a code cut short or mistyped
//          is caught with a clear message instead of half a player
// A file holds the same save as readable JSON, with a check of its own.
//
// The Star Race place travels as a race pass (Race.pass in js/race.js): a
// one-time key from the race server, with the racer's id. The device that
// imports it claims the place with a key of its own (Race.claim), and this
// one stops racing. The key itself never leaves this device.
//
// Left behind, as they only work on this device:
//   - the Star Race key, and what this device last sent the race
//   - the anonymous tuning id (js/tuning.js, kept apart from the save): the
//     copy left here plays on under it, and two copies sharing one id would
//     muddle each other's records. The new device makes its own. Sharing
//     play data is a choice for the whole device, so that stays too.

const TRANSFER = {
  FORMAT: 1, // a race pass (race.move) came later, and a game from before it simply leaves it out
  PREFIX: 'IBP',
  KIND: 'infinite-bubble-player', // marks a file as ours
  MAX_TEXT: 2_000_000, // far past any player: anything longer is something else
  MAX_SAVE: 4_000_000, // a code never opens to more than this (nor a bad one to gigabytes)
  ERRORS: {
    empty: 'Paste a player’s code first, or choose their file.',
    not_ours: 'That isn’t an Infinite Bubble player. Codes start with IBP.',
    cut: 'That code is cut short. Copy it again, all of it, right to the end.',
    damaged: 'That code doesn’t add up: part of it is missing or mistyped. Copy it again, all of it.',
    file_damaged: 'That file is damaged: part of it is missing or changed. Save it again on the other device.',
    newer: 'That player comes from a newer version of Infinite Bubble. Update the game first, then import again.',
    not_player: 'That doesn’t hold a player this game can read.',
    cant_open: 'This browser can’t open squeezed codes. Try the file instead, or update the browser.',
  },
};

class TransferError extends Error {
  constructor(code) {
    super(TRANSFER.ERRORS[code] || code);
    this.code = code;
  }
}

// Bytes through a (de)compression stream, stopping at `max` bytes out.
async function transferPipe(bytes, stream, max = Infinity) {
  const out = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await out.read();
    if (done) break;
    size += value.length;
    if (size > max) { out.cancel().catch(() => {}); throw new TransferError('damaged'); }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) { all.set(part, at); at += part.length; }
  return all;
}

const Base64url = {
  encode(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  decode(text) {
    if (!/^[\w-]*$/.test(text)) throw new TransferError('damaged');
    const s = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
    return Uint8Array.from(s, c => c.charCodeAt(0));
  },
};

const Transfer = {
  // A copy of the player for another device, with what only works here left
  // out. pass: a race pass for this racer (Race.pass), to take their place along.
  pack(p, now = Date.now(), pass = '') {
    const player = JSON.parse(JSON.stringify(p));
    if (player.race) {
      const r = player.race;
      // A pass waiting to be claimed here (imported, not yet online) goes on with them.
      const move = pass && r.id ? { id: r.id, pass } : r.move ? { id: r.move.id, pass: r.move.pass } : null;
      for (const k of ['id', 'key', 'sent', 'move', 'moved']) delete r[k];
      if (move) r.move = move;
    }
    return { release: typeof TUNING !== 'undefined' ? TUNING.VERSION : '', saved: new Date(now).toISOString(), player };
  },

  check(s) { return U.hash(s).toString(16).padStart(8, '0'); },

  // ---- Out ----
  async code(p, now, pass) { return this.encode(this.pack(p, now, pass)); },
  async encode(save) {
    const levels = save.player?.levels && this.packLevels(save.player.levels);
    if (levels != null) save = { ...save, player: { ...save.player, levels } };
    const bytes = new TextEncoder().encode(JSON.stringify(save));
    let squeezed = null;
    try { squeezed = await transferPipe(bytes, new CompressionStream('deflate-raw')); } catch { /* not in this browser: plain */ }
    const body = `${TRANSFER.PREFIX}${TRANSFER.FORMAT}.${squeezed ? 'd' : 'j'}.${Base64url.encode(squeezed || bytes)}`;
    return `${body}.${this.check(body)}`;
  },

  // In a code, the Star Map's levels ({ 1: { stars: 3, score: 12345 }, … })
  // go as one string, '312345,22000,…': each level's stars, then its score,
  // level after level ('7=' before one that skips ahead). Most of a long
  // player's save is levels, and this halves them, squeezed. null if any
  // level holds something else, which then goes as it is.
  packLevels(levels) {
    const out = [];
    let prev = 0;
    for (const [k, l] of Object.entries(levels)) {
      const n = Number(k);
      if (!/^[1-9]\d*$/.test(k) || !l || Object.keys(l).length !== 2) return null;
      if (!Number.isInteger(l.stars) || l.stars < 0 || l.stars > 3 || !Number.isSafeInteger(l.score) || l.score < 0) return null;
      out.push(`${n === prev + 1 ? '' : `${n}=`}${l.stars}${l.score}`);
      prev = n;
    }
    return out.join(',');
  },
  unpackLevels(s) {
    const levels = {};
    let n = 0;
    for (const part of s ? s.split(',') : []) {
      const m = /^(?:([1-9]\d*)=)?([0-3])(\d+)$/.exec(part);
      if (!m) throw new TransferError('damaged');
      n = m[1] ? Number(m[1]) : n + 1;
      levels[n] = { stars: Number(m[2]), score: Number(m[3]) };
    }
    return levels;
  },

  // The same save as a file: { name, text }.
  file(p, now = Date.now(), pass = '') {
    const { release, saved, player } = this.pack(p, now, pass);
    const text = JSON.stringify({ kind: TRANSFER.KIND, format: TRANSFER.FORMAT, release, saved, player, check: this.check(JSON.stringify(player)) }, null, 2);
    return { name: this.fileName(p, now), text };
  },
  fileName(p, now = Date.now()) {
    const slug = String(p.name).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return `infinite-bubble-${slug || 'player'}-${U.todayKey(new Date(now))}.json`;
  },

  // ---- In ----
  // A pasted code or a file's text: { player, release, saved }, the player
  // checked and brought up to date, not yet on this device (see add).
  // Throws a TransferError whose message says what to do.
  async read(text) {
    const s = String(text ?? '').trim();
    if (!s) throw new TransferError('empty');
    if (s.length > TRANSFER.MAX_TEXT) throw new TransferError('not_ours');
    return this.unpack(s.startsWith('{') ? this.fromFile(s) : await this.fromCode(s));
  },

  async fromCode(s) {
    const code = s.replace(/\s+/g, ''); // messages and notes may wrap it
    const m = /^IBP(\d+)\./i.exec(code);
    if (!m || Number(m[1]) < 1) throw new TransferError('not_ours');
    if (Number(m[1]) > TRANSFER.FORMAT) throw new TransferError('newer');
    const parts = code.split('.');
    if (parts.length < 4 || parts[3].length < 8) throw new TransferError('cut');
    if (parts.length > 4 || this.check(parts.slice(0, 3).join('.')) !== parts[3]) throw new TransferError('damaged');
    const [, mode, data] = parts;
    if (mode !== 'd' && mode !== 'j') throw new TransferError('damaged');
    let bytes;
    try { bytes = Base64url.decode(data); } catch { throw new TransferError('damaged'); }
    if (mode === 'd') {
      let unsqueeze;
      try { unsqueeze = new DecompressionStream('deflate-raw'); } catch { throw new TransferError('cant_open'); }
      try { bytes = await transferPipe(bytes, unsqueeze, TRANSFER.MAX_SAVE); } catch { throw new TransferError('damaged'); }
    }
    let save;
    try { save = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw new TransferError('damaged'); }
    if (typeof save?.player?.levels === 'string') save.player.levels = this.unpackLevels(save.player.levels);
    return save;
  },

  fromFile(s) {
    let f;
    try { f = JSON.parse(s); } catch { throw new TransferError('file_damaged'); }
    if (!f || f.kind !== TRANSFER.KIND) throw new TransferError('not_ours');
    if (f.format > TRANSFER.FORMAT) throw new TransferError('newer');
    if (!f.player || typeof f.player !== 'object') throw new TransferError('not_player');
    if (f.check !== this.check(JSON.stringify(f.player))) throw new TransferError('file_damaged');
    return { release: f.release, saved: f.saved, player: f.player };
  },

  unpack(save) {
    const p = save && typeof save === 'object' ? save.player : null;
    if (this.problem(p)) throw new TransferError('not_player');
    // Never a race key from elsewhere, even in a file edited by hand: only a
    // race pass, which the race server checks before it lets anyone in.
    if (p.race) {
      const m = p.race.move;
      Object.assign(p.race, { id: null, key: null, sent: null });
      delete p.race.move;
      delete p.race.moved;
      if (m && Number.isSafeInteger(m.id) && m.id > 0 && typeof m.pass === 'string' && /^[0-9a-f]{48}$/.test(m.pass)) p.race.move = { id: m.id, pass: m.pass };
    }
    p.id ??= Store.newId();
    Store.migrate(p); // a save from an older release gains what it lacks
    const saved = new Date(save.saved);
    return { player: p, release: typeof save.release === 'string' ? save.release : '', saved: isNaN(saved) ? null : saved };
  },

  // What's wrong with a player's shape, or '' if nothing: enough that the
  // game can't trip over it later. Missing fields are fine (Store.migrate).
  problem(p) {
    const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
    const count = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    const maybe = (v, ok) => v == null || ok(v);
    if (!obj(p)) return 'player';
    if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 40) return 'name';
    if (!SIGNS.some(s => s.id === p.sign)) return 'sign';
    if (!maybe(p.id, v => typeof v === 'string' && /^[\w-]{1,40}$/.test(v))) return 'id';
    if (!maybe(p.theme, v => typeof v === 'string')) return 'theme';
    for (const k of ['levels', 'powerups', 'stats', 'settings', 'tips', 'daily', 'forge', 'festivals', 'race', 'quests', 'sigils']) if (!maybe(p[k], obj)) return k;
    for (const k of ['themesOwned', 'sigilsOwed']) if (!maybe(p[k], Array.isArray)) return k;
    for (const k of ['stardust', 'lives', 'lifeTs', 'winStreak', 'chestBase', 'chestsOpened']) if (!maybe(p[k], count)) return k;
    if (!maybe(p.unlocked, v => Number.isInteger(v) && v >= 1)) return 'unlocked';
    for (const [n, l] of Object.entries(p.levels || {})) {
      if (!/^[1-9]\d*$/.test(n) || !obj(l) || !maybe(l.stars, v => count(v) && v <= 3) || !maybe(l.score, count)) return 'levels';
    }
    if (!Object.values(p.powerups || {}).every(count)) return 'powerups';
    if (!Object.values(p.stats || {}).every(v => v == null || typeof v === 'number' || typeof v === 'string')) return 'stats';
    if (!['soundVol', 'musicVol'].every(k => maybe(p.settings?.[k], v => count(v) && v <= 1))) return 'settings';
    return '';
  },

  // The player here with the same id: the same player, from another device or an earlier export.
  clash(p) { return Store.data.players.find(x => x.id === p.id) || null; },

  // Put a read player on this device. how: 'replace' takes the place of
  // the player here with its id; otherwise it comes in beside everyone,
  // with a new id if its own is taken. Returns the player.
  add(p, how = 'new') {
    const players = Store.data.players;
    const i = players.findIndex(x => x.id === p.id);
    if (how === 'replace' && i >= 0) {
      // A race place here stays with them: it's the same player, and
      // dropping its key would leave them on the boards for good. A race pass
      // in the import goes unused, and its place stays where it was.
      if (Race.joined(players[i])) p.race = players[i].race;
      players[i] = p;
    } else {
      if (i >= 0) p.id = Store.newId();
      players.push(p);
    }
    Store.save();
    return p;
  },
};

if (typeof module !== 'undefined') module.exports = { Transfer, TRANSFER, TransferError };
