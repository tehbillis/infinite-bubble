'use strict';
// Moving a player to another device (js/transfer.js): codes and files out
// and back, the checks that catch a code cut short or mistyped, saves from
// older and newer releases, the Star Race key left behind and a race pass
// taken along, and a player who is already on the device.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, LOGIC } = require('../../tools/load');

// A game with its own storage. squeeze: whether the browser has
// CompressionStream (and DecompressionStream).
function game({ squeeze = true } = {}) {
  const mem = new Map();
  const localStorage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); } };
  const streams = squeeze ? { CompressionStream, DecompressionStream } : {};
  const g = load([...LOGIC, 'seasons.js', 'storage.js', 'tuning.js', 'race.js', 'transfer.js'], {
    globals: { localStorage, location: { search: '?date=2026-07-10' }, URLSearchParams, TextEncoder, TextDecoder, Blob, btoa, atob, ...streams },
  });
  g.Store.load();
  return { Store: g.Store, Transfer: g.Transfer, TRANSFER: g.TRANSFER, CONFIG: g.CONFIG, Race: g.Race, mem };
}

// Objects made inside the game's context, as plain ones (deepEqual compares prototypes).
const plain = v => JSON.parse(JSON.stringify(v));

// What read() turned it down with ('' if it read).
async function refused(Transfer, text) {
  try { await Transfer.read(text); } catch (e) { return e.code || `threw ${e.message}`; }
  return '';
}

// A player partway through the campaign, racing.
function racer(Store, at = 40) {
  const p = Store.addPlayer('Willow', 'sagittarius');
  p.unlocked = at;
  for (let n = 1; n < at; n++) p.levels[n] = { stars: 1 + (n % 3), score: 1000 + n * 137 };
  Object.assign(p, { stardust: 842, powerups: { comet: 2, bomb: 1 }, theme: 'tarot', winStreak: 2 });
  Object.assign(p.stats, { wins: 51, popped: 4321, spirits: 210 });
  p.settings.musicVol = 0.25;
  p.tips.bomb = true;
  Store.retireHints(p); // as winning past level 30 does
  p.race = { id: 41, key: 'f'.repeat(48), global: false, sent: '{"week":"2026-W28"}', week: '2026-W28', stars: 9, wins: 4, freed: 30, sky: 0 };
  Store.save();
  return p;
}

test('a player goes out as a code and comes back the same, without their Star Race key', async () => {
  const { Store, Transfer, Race } = game();
  const p = racer(Store);
  const code = await Transfer.code(p);
  assert.match(code, /^IBP1\.d\.[\w-]+\.[0-9a-f]{8}$/);

  const sent = await Transfer.fromCode(code);
  assert.equal(JSON.stringify(sent).includes('f'.repeat(48)), false, 'the key never leaves');
  assert.deepEqual(Object.keys(sent.player.race).filter(k => ['id', 'key', 'sent'].includes(k)), []);
  assert.ok(Race.joined(p), 'exporting changes nothing here');

  const back = await Transfer.read(code);
  const want = plain(p);
  Object.assign(want.race, { id: null, key: null, sent: null });
  assert.deepEqual(plain(back.player), want);
  assert.equal(Race.joined(back.player), false);
  assert.match(back.release, /^v\d+$/, 'the release it came from');
  assert.ok(back.saved && !isNaN(back.saved), 'and when');
});

test('levels pack small in a code, gaps and all, and anything unusual goes as it is', () => {
  const { Transfer } = game();
  const levels = { 1: { stars: 3, score: 12345 }, 2: { stars: 0, score: 0 }, 5: { stars: 2, score: 99 } };
  const packed = Transfer.packLevels(levels);
  assert.equal(packed, '312345,00,5=299');
  assert.deepEqual(plain(Transfer.unpackLevels(packed)), levels);
  assert.deepEqual(plain(Transfer.unpackLevels('')), {});
  assert.equal(Transfer.packLevels({ 1: { stars: 3, score: 1, extra: true } }), null);
  assert.equal(Transfer.packLevels({ 1: { stars: 4, score: 1 } }), null);
});

test('without CompressionStream the code goes plain and still reads; a squeezed one says to use the file', async () => {
  const old = game({ squeeze: false });
  const p = racer(old.Store, 12);
  const code = await old.Transfer.code(p);
  assert.match(code, /^IBP1\.j\./);
  assert.equal((await old.Transfer.read(code)).player.unlocked, 12);
  assert.equal((await game().Transfer.read(code)).player.unlocked, 12, 'and on a browser that can squeeze');

  const squeezed = await game().Transfer.code(p);
  assert.equal(await refused(old.Transfer, squeezed), 'cant_open');
  assert.match(old.TRANSFER.ERRORS.cant_open, /file/);
});

test('a code cut short or mistyped is caught, never half read', async () => {
  const { Store, Transfer } = game();
  const code = await Transfer.code(racer(Store));
  const known = new Set(['cut', 'damaged', 'not_ours', 'empty']);
  for (let n = 0; n < code.length; n++) {
    const why = await refused(Transfer, code.slice(0, n));
    assert.ok(known.has(why), `cut to ${n} characters: ${why || 'it read'}`);
  }
  assert.equal(await refused(Transfer, code.slice(0, -1)), 'cut');
  assert.equal(await refused(Transfer, code.slice(0, -9)), 'cut', 'the check and its dot gone');
  assert.equal(await refused(Transfer, code.slice(0, 200)), 'cut');

  // One character changed, anywhere in the data, or a character dropped from its middle.
  for (const at of [7, 40, Math.floor(code.length / 2), code.length - 10]) {
    const c = code[at] === 'A' ? 'B' : 'A';
    assert.equal(await refused(Transfer, code.slice(0, at) + c + code.slice(at + 1)), 'damaged', `changed at ${at}`);
  }
  assert.equal(await refused(Transfer, code.slice(0, 300) + code.slice(301)), 'damaged');
  assert.equal(await refused(Transfer, `${code}${code}`), 'damaged', 'pasted twice');

  // Wrapped by a chat app, with spaces round it: that's fine.
  const wrapped = `  ${code.match(/.{1,60}/g).join('\n')} \n`;
  assert.equal((await Transfer.read(wrapped)).player.name, 'Willow');
});

test('a code or file from a newer format asks for the game to be updated first', async () => {
  const { Transfer, TRANSFER } = game();
  assert.equal(await refused(Transfer, 'IBP2.d.AAAA.12345678'), 'newer');
  assert.equal(await refused(Transfer, 'IBP12.z.anything-at-all'), 'newer', 'whatever its shape');
  assert.equal(await refused(Transfer, JSON.stringify({ kind: TRANSFER.KIND, format: 2, player: {} })), 'newer');
  assert.match(TRANSFER.ERRORS.newer, /Update the game first/);
});

test('an export from an older release comes in through migrate', async () => {
  const { Transfer, CONFIG } = game();
  // Shaped as an early save: no lives, chests, volumes, festivals or sigils yet.
  const levels = {};
  for (let n = 1; n <= 12; n++) levels[n] = { stars: 3, score: 900 };
  const player = { id: 'pold1', name: 'Rowan', sign: 'aquarius', unlocked: 13, levels, stardust: 300, powerups: { bomb: 1 }, settings: { sound: false, music: true, haptics: true } };
  const code = await Transfer.encode({ release: 'v3', saved: '2026-01-02T10:00:00.000Z', player });
  const { player: p, release, saved } = await Transfer.read(code);
  assert.equal(release, 'v3');
  assert.equal(saved.toISOString(), '2026-01-02T10:00:00.000Z');
  assert.deepEqual([p.id, p.unlocked, p.stardust, p.powerups.bomb], ['pold1', 13, 300, 1]);
  assert.equal(p.lives, CONFIG.MAX_LIVES);
  assert.equal(p.settings.soundVol, 0, 'sound was off: its volume starts at 0');
  assert.equal(p.settings.musicVol, 0.7);
  assert.equal(p.chestBase, 30, '36 stars: six towards the next chest');
  assert.deepEqual(plain([p.festivals, p.themesOwned, p.sigilsOwed, p.sigils]), [{}, [], [], null]);
  assert.equal(p.stats.bestDrop, 0);
});

test('the file is readable JSON and reads back; a changed or cut file is caught', async () => {
  const { Store, Transfer, TRANSFER } = game();
  const p = racer(Store);
  const { name, text } = Transfer.file(p, new Date(2026, 11, 22, 9).getTime());
  assert.equal(name, 'infinite-bubble-willow-2026-12-22.json');
  const f = JSON.parse(text);
  assert.deepEqual([f.kind, f.format, typeof f.check], [TRANSFER.KIND, 1, 'string']);
  assert.equal(f.player.levels[3].score, 1000 + 3 * 137, 'levels as they are, to read');
  assert.equal(text.includes('f'.repeat(48)), false);

  const back = await Transfer.read(text);
  assert.equal(back.player.unlocked, 40);
  assert.equal(back.player.race.id, null);
  assert.equal(await refused(Transfer, text.replace('"stardust": 842', '"stardust": 99999')), 'file_damaged');
  assert.equal(await refused(Transfer, text.slice(0, text.length / 2)), 'file_damaged');
  assert.equal(Transfer.fileName({ name: 'Zoë the Brave!' }, new Date(2026, 0, 5).getTime()), 'infinite-bubble-zoe-the-brave-2026-01-05.json');
  assert.equal(Transfer.fileName({ name: '✦✦' }, new Date(2026, 0, 5).getTime()), 'infinite-bubble-player-2026-01-05.json');
});

test('a race pass goes with the export, as a code and as a file, and the key stays here', async () => {
  const { Store, Transfer, Race } = game();
  const p = racer(Store);
  const pass = '0123456789abcdef'.repeat(3);
  for (const text of [await Transfer.code(p, undefined, pass), Transfer.file(p, undefined, pass).text]) {
    assert.equal(text.includes('f'.repeat(48)), false, 'the key never leaves');
    const { player } = await Transfer.read(text);
    assert.deepEqual(plain(player.race.move), { id: 41, pass });
    assert.equal(Race.joined(player), false, 'not racing until the pass is claimed');
    assert.equal(Race.moving(player), true);
    assert.equal(player.race.stars, 9, 'the week comes too');
  }
  assert.deepEqual(plain(Transfer.pack(p, undefined, pass).player.race.move), { id: 41, pass });
  assert.ok(Race.joined(p) && !p.race.move, 'exporting changes nothing here');

  // Imported, not yet claimed (no race to ask), and exported on again:
  // the pass goes with them, without the key this device made for it.
  const { player: here } = await Transfer.read(await Transfer.code(p, undefined, pass));
  here.race.move.key = 'c'.repeat(48);
  const { player: next } = await Transfer.read(await Transfer.code(here));
  assert.deepEqual(plain(next.race.move), { id: 41, pass });

  // A pass that isn't one is dropped: only the race server's own pass gets in.
  const ok = { id: 'pa', name: 'Ash', sign: 'leo' };
  for (const move of [{ id: 7, pass: 'short' }, { id: '7', pass }, { id: -1, pass }, { pass }, 'pass']) {
    const { player } = await Transfer.read(await Transfer.encode({ release: 'v18', saved: '', player: { ...ok, race: { week: '2026-W28', move, moved: true } } }));
    assert.deepEqual(plain(player.race), { week: '2026-W28', id: null, key: null, sent: null }, JSON.stringify(move));
  }
  const { player: withKey } = await Transfer.read(await Transfer.encode({ release: 'v18', saved: '', player: { ...ok, race: { move: { id: 7, pass, key: 'a'.repeat(48) } } } }));
  assert.deepEqual(plain(withKey.race.move), { id: 7, pass }, 'a key someone added is left out');
});

test('what isn\'t a player is turned away, and a race place never comes in', async () => {
  const { Transfer, TRANSFER } = game();
  assert.equal(await refused(Transfer, '   '), 'empty');
  assert.equal(await refused(Transfer, 'hello there'), 'not_ours');
  assert.equal(await refused(Transfer, '{"kind":"something-else"}'), 'not_ours');
  const ok = { id: 'pa', name: 'Ash', sign: 'leo' };
  const bad = [
    { ...ok, name: '' }, { ...ok, name: undefined }, { ...ok, sign: 'pluto' }, { ...ok, id: 'has spaces' },
    { ...ok, levels: [1, 2] }, { ...ok, levels: { 1: { stars: 9 } } }, { ...ok, unlocked: 0 }, { ...ok, stardust: 'lots' },
    { ...ok, powerups: { comet: -1 } }, { ...ok, settings: { soundVol: 5 } }, { ...ok, themesOwned: 'all' },
  ];
  for (const player of bad) {
    assert.equal(await refused(Transfer, await Transfer.encode({ release: 'v16', saved: '', player })), 'not_player', JSON.stringify(player));
  }
  assert.equal(await refused(Transfer, await Transfer.encode({ release: 'v16', saved: '', player: null })), 'not_player');

  // A save made by hand with a race id and key in it: they are left out.
  const { player } = await Transfer.read(await Transfer.encode({ release: 'v16', saved: '', player: { ...ok, race: { id: 7, key: 'a'.repeat(48), week: '2026-W28', stars: 3 } } }));
  assert.deepEqual(plain(player.race), { id: null, key: null, week: '2026-W28', stars: 3, sent: null });
  // A save with no id gets one.
  const { player: noId } = await Transfer.read(await Transfer.encode({ release: 'v16', saved: '', player: { name: 'Ash', sign: 'leo' } }));
  assert.match(noId.id, /^p\w+$/);
  for (const code of Object.keys(TRANSFER.ERRORS)) assert.ok(TRANSFER.ERRORS[code].length < 120, `${code}: short`);
});

test('a player already here: replace overwrites them in place, keep both gives the import a new id', async () => {
  const { Store, Transfer, Race, CONFIG, mem } = game();
  const first = Store.addPlayer('Ash', 'leo');
  const here = racer(Store, 12);
  here.race = null; // left the race before exporting
  const moved = JSON.parse(JSON.stringify(here));
  Object.assign(moved, { unlocked: 60, stardust: 1500 });
  const code = await Transfer.encode({ release: 'v16', saved: '', player: moved });

  // Keep both: two Willows, the import with an id of its own.
  let { player: p } = await Transfer.read(code);
  assert.equal(Transfer.clash(p), here);
  Transfer.add(p, 'both');
  assert.equal(Store.data.players.length, 3);
  assert.notEqual(p.id, here.id);
  assert.equal(here.unlocked, 12, 'the one here is untouched');
  assert.equal(JSON.parse(mem.get(CONFIG.STORAGE_KEY)).players.length, 3, 'saved');
  Store.deletePlayer(p);

  // Replace: the import takes their place in the list, progress and all.
  ({ player: p } = await Transfer.read(code));
  Transfer.add(p, 'replace');
  assert.deepEqual(plain(Store.data.players.map(x => [x.id, x.unlocked])), [[first.id, 1], [here.id, 60]]);
  assert.equal(Store.data.players[1], p);

  // Replacing a player who races here keeps their race place: the key isn't
  // lost. A race pass in the import goes unused.
  Store.data.players[1].race = { id: 9, key: 'b'.repeat(48), global: true, week: '2026-W28', stars: 2 };
  ({ player: p } = await Transfer.read(await Transfer.encode({ release: 'v18', saved: '', player: { ...moved, race: { move: { id: 41, pass: 'e'.repeat(48) } } } })));
  assert.equal(Race.joined(p), false, 'nothing comes in with the import');
  Transfer.add(p, 'replace');
  assert.ok(Race.joined(Store.data.players[1]));
  assert.equal(Store.data.players[1].race.id, 9);
  assert.equal(Race.moving(Store.data.players[1]), false);

  // Nobody here with its id: it comes in as it is.
  const other = await Transfer.read(await Transfer.encode({ release: 'v16', saved: '', player: { id: 'pnew', name: 'Rowan', sign: 'aries' } }));
  assert.equal(Transfer.clash(other.player), null);
  Transfer.add(other.player);
  assert.equal(Store.data.players.at(-1).id, 'pnew');
});
