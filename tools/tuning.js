#!/usr/bin/env node
'use strict';
// Reads the tuning data from the race server (route tuning_read), so it can
// be studied here without phpMyAdmin. Read-only: it can only fetch the views
// in server/schema.sql, and only with the read key.
//
//   node tools/tuning.js setup [server]   make a read key; prints the hash for the server's settings
//   node tools/tuning.js pull [--since YYYY-MM-DD]   fetch every view into tuning-data/
//   node tools/tuning.js report [--from v13] [--since YYYY-MM-DD]   campaign levels against their targets
//
// The key and server address are kept in ~/.config/infinite-bubble/tuning.json
// (or $IB_TUNING_CONFIG), never in the repository. Pulled data goes to
// tuning-data/, which git ignores: it holds race names.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const CONFIG = process.env.IB_TUNING_CONFIG || path.join(os.homedir(), '.config', 'infinite-bubble', 'tuning.json');
const DATA = path.join(__dirname, '..', 'tuning-data');
const VIEWS = ['play_log', 'level_summary', 'forge_summary', 'stardust_sources', 'stardust_by_day', 'feature_use', 'player_summary', 'error_summary'];
const DEFAULT_API = 'https://infinitebubbleapi.williamgreen.dev/';

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const readConfig = () => (fs.existsSync(CONFIG) ? JSON.parse(fs.readFileSync(CONFIG, 'utf8')) : null);

async function call(api, body) {
  const res = await fetch(`${api}${api.includes('?') ? '&' : '?'}r=tuning_read`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify(body),
  });
  let data = null;
  try { data = await res.json(); } catch { /* not JSON */ }
  if (!data || !data.ok) {
    const why = data ? data.error : `HTTP ${res.status}`;
    const help = {
      no_route: 'The server is older than this tool: upload server/race/index.php.',
      tuning_read_off: 'The server has no tuning_read_hash yet: add the hash from `setup` to ib-race-config.php.',
      bad_key: 'The server\'s tuning_read_hash doesn\'t match this key: paste the hash from `setup` again.',
    }[why] || '';
    throw new Error(`tuning_read refused: ${why}. ${help}`);
  }
  return data;
}

async function setup() {
  const old = readConfig();
  const api = args[1] || (old && old.api) || DEFAULT_API;
  const key = (old && old.key) || crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(path.dirname(CONFIG), { recursive: true, mode: 0o700 });
  fs.writeFileSync(CONFIG, JSON.stringify({ api, key }, null, 2) + '\n', { mode: 0o600 });
  console.log(`Key kept in ${CONFIG} (only you can read it). Server: ${api}`);
  console.log('Add this line to ib-race-config.php on the server, inside the return [ ... ]:\n');
  console.log(`  'tuning_read_hash' => '${crypto.createHash('sha256').update(key).digest('hex')}',\n`);
}

async function pull() {
  const cfg = readConfig();
  if (!cfg) throw new Error('No read key yet: run `node tools/tuning.js setup` first.');
  const since = opt('--since');
  fs.mkdirSync(DATA, { recursive: true });
  for (const view of VIEWS) {
    const rows = [];
    for (let offset = 0; ; ) {
      const page = await call(cfg.api, { key: cfg.key, view, offset, ...(view === 'play_log' && since ? { since } : {}) });
      rows.push(...page.rows);
      if (!page.more) break;
      offset += page.rows.length;
    }
    fs.writeFileSync(path.join(DATA, `${view}.json`), JSON.stringify(rows, null, 1));
    console.log(`${view.padEnd(17)} ${rows.length} rows`);
  }
  fs.writeFileSync(path.join(DATA, 'pulled.json'), JSON.stringify({ at: new Date().toISOString(), api: cfg.api, since: since || null }) + '\n');
  console.log(`saved in ${path.relative(process.cwd(), DATA) || DATA}/`);
}

// Campaign first tries against the level's target pass rate, in bands of levels.
function report() {
  const file = path.join(DATA, 'play_log.json');
  if (!fs.existsSync(file)) throw new Error('No data yet: run `node tools/tuning.js pull` first.');
  const { load } = require('./load');
  const { Levels } = load();
  const from = Number(String(opt('--from') || 'v0').replace(/^v/, ''));
  const since = opt('--since') || '';
  const rows = JSON.parse(fs.readFileSync(file, 'utf8')).filter(r => r.mode === 'campaign' && r.level
    && Number(String(r.version || 'v0').replace(/^v/, '')) >= from && String(r.played_at) >= since);
  const firsts = rows.filter(r => Number(r.replay) === 0 && r.ended !== 'quit');
  const pct = (a, b) => (b ? `${Math.round(100 * a / b)}%` : '-');
  const median = xs => { const s = xs.slice().sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
  const BANDS = [[1, 10], [11, 30], [31, 60], [61, 100], [101, 150], [151, 300], [301, 100000]];
  console.log(`${rows.length} campaign attempts, ${firsts.length} first tries${from ? ` from v${from}` : ''}${since ? ` since ${since}` : ''}`);
  console.log('levels     first tries players  won  target  casts used (median, wins)');
  for (const [a, b] of BANDS) {
    const band = firsts.filter(r => r.level >= a && r.level <= b);
    if (!band.length) continue;
    const won = band.filter(r => r.ended === 'won');
    const target = band.reduce((t, r) => t + Levels.campaign(Number(r.level)).pass, 0) / band.length;
    const used = median(won.map(r => r.casts_used / r.casts_allowed));
    console.log(`${`${a}-${b > 99999 ? '' : b}`.padEnd(10)} ${String(band.length).padStart(11)} ${String(new Set(band.map(r => r.player)).size).padStart(7)} ${pct(won.length, band.length).padStart(4)} ${pct(target, 1).padStart(7)}  ${Number.isNaN(used) ? '-' : pct(used, 1)}`);
  }
  // The levels furthest from their target, with at least 3 first tries.
  const by = {};
  for (const r of firsts) (by[r.level] = by[r.level] || []).push(r);
  const off = Object.entries(by).filter(([, rs]) => rs.length >= 3).map(([n, rs]) => {
    const won = rs.filter(r => r.ended === 'won').length / rs.length;
    return { n: Number(n), tries: rs.length, won, target: Levels.campaign(Number(n)).pass };
  }).sort((x, y) => Math.abs(y.won - y.target) - Math.abs(x.won - x.target)).slice(0, 10);
  if (off.length) {
    console.log('\nfurthest from target (3+ first tries):');
    for (const o of off) console.log(`  level ${String(o.n).padEnd(5)} ${pct(o.won, 1).padStart(4)} won of ${o.tries}, target ${pct(o.target, 1)}`);
  }
  // The bot against people, at levels as they are now (the same casts allowed):
  // people's casts (a powerup counts as one) over the bot's median game scaled
  // to people (level.people). Near 1 means the bot and PEOPLE in js/levels.js
  // are right; a band or kind of sky far from 1 needs PEOPLE refitted. A loss,
  // or a win that bought a continue, needed more than was allowed.
  const now = new Map();
  const level = n => { if (!now.has(n)) now.set(n, Levels.generate(Levels.campaign(n))); return now.get(n); };
  const same = firsts.filter(r => Number(r.casts_allowed) === level(Number(r.level)).shots).map(r => {
    const l = level(Number(r.level));
    const need = r.ended === 'won' && Number(r.continues) === 0 ? Number(r.casts_used) + Number(r.powerups) : Infinity;
    const kind = l.boss ? 'Full Moon' : l.layout === 'reveal' ? 'tall sky' : l.objective === 'rescue' ? 'familiars' : l.descendEvery ? 'veil' : 'plain';
    return { n: Number(r.level), ratio: need / (l.botUsed * (l.people || 1)), won: r.ended === 'won', pass: l.pass, kind };
  });
  console.log(`\nthe bot against people: ${same.length} first tries at levels as they are now (people / bot x people's rate; 1 = right)`);
  if (!same.length) return;
  const line = (label, g) => g.length && console.log(`  ${label.padEnd(12)} ${String(g.length).padStart(4)} tries  ratio ${median(g.map(o => o.ratio)).toFixed(2)}  won ${pct(g.filter(o => o.won).length, g.length).padStart(4)} target ${pct(g.reduce((t, o) => t + o.pass, 0) / g.length, 1)}`);
  for (const [a, b] of BANDS) line(`levels ${a}-${b > 99999 ? '' : b}`, same.filter(o => o.n >= a && o.n <= b));
  for (const k of ['plain', 'familiars', 'tall sky', 'veil', 'Full Moon']) line(k, same.filter(o => o.n > 10 && o.kind === k));
}

const cmd = { setup, pull, report }[args[0]];
if (!cmd) {
  console.log('usage: node tools/tuning.js setup [server] | pull [--since YYYY-MM-DD] | report [--from v13] [--since YYYY-MM-DD]');
  process.exit(1);
}
Promise.resolve(cmd()).catch(e => { console.error(e.message); process.exit(1); });
