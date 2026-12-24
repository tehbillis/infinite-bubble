<?php
// Infinite Bubble: the Star Race server.
//
// A small JSON API that keeps the weekly race boards: one for everyone, and
// one for each group of friends. The game (on GitHub Pages) calls it with
// POST requests to index.php?r=<route>, the body JSON sent as text/plain so
// browsers send no preflight request first. Every reply is JSON:
// { "ok": true, ... } or { "ok": false, "error": "<code>" }.
//
// Players have no passwords. Joining gives the device a random key, which it
// sends with every call; the database keeps only the key's SHA-256 hash.
// To move to another device, a racer exports their player with a race pass
// in it (route pass): a one-time key that lets the new device take over the
// place with a key of its own (pass_claim). The old key then stops working.
//
// Settings (the database login and the allowed web addresses) are read from
// ib-race-config.php in a folder above this one, outside the public web
// folder: see ib-race-config.sample.php. Runs on PHP 7.4 and later.

declare(strict_types=1);

const SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I to confuse
const BOARD_SIZE = 50;
const MAX_GROUPS = 10; // groups one racer can be in
const MAX_MEMBERS = 30; // racers in one group
const PASS_DAYS = 7; // how long a race pass can be claimed
// The largest numbers a week can plausibly hold; anything above is refused.
const LIMITS = ['stars' => 3000, 'wins' => 5000, 'freed' => 200000, 'sky' => 50000000, 'level' => 100000, 'total' => 300000];
// Tuning data taken in one call, of each kind (js/tuning.js sends less).
const TUNE_BATCH = ['attempts' => 50, 'counts' => 200, 'errors' => 20, 'snapshots' => 10];
// The tuning data's views that route tuning_read hands out (schema.sql), and
// the most rows of one in a reply (ask again with offset for the rest).
const TUNING_VIEWS = ['play_log', 'level_summary', 'forge_summary', 'stardust_sources', 'stardust_by_day', 'feature_use', 'player_summary', 'error_summary'];
const TUNING_PAGE = 5000;

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

$config = load_config();
if ($config === null) fail(503, 'setup'); // no settings file yet: the game keeps the race hidden
allow_origin($config['origins'] ?? []);
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') fail(405, 'post_only');

$raw = (string) file_get_contents('php://input', false, null, 0, 65536);
$in = $raw === '' ? [] : json_decode($raw, true);
if (!is_array($in)) fail(400, 'bad_json');

try {
  $db = connect($config);
  $salt = (string) ($config['salt'] ?? '');
  limit($db, $salt, 'all', 240, 60);
  route($db, $salt, (string) ($_GET['r'] ?? ''), $in);
} catch (PDOException $e) {
  error_log('Star Race: ' . $e->getMessage());
  fail(503, 'database');
}

// ---------- Routes ----------

function route(PDO $db, string $salt, string $r, array $in): void {
  switch ($r) {
    case 'ping':
      $db->query('SELECT 1 FROM racers LIMIT 1'); // also proves the tables are there
      reply(['week' => this_week(), 'version' => 1]);

    case 'join': // become a racer: name and sign in, this device's id and key out
      limit($db, $salt, 'join', 30, 3600);
      $key = bin2hex(random_bytes(24));
      $db->prepare('INSERT INTO racers (key_hash, name, sign, on_global) VALUES (?, ?, ?, ?)')
        ->execute([hash('sha256', $key), clean_name($in['name'] ?? '', 16), sign($in['sign'] ?? ''), empty($in['global']) ? 0 : 1]);
      reply(['id' => (int) $db->lastInsertId(), 'key' => $key]);

    case 'card': // this week's numbers for this racer
      $me = racer($db, $in);
      $week = week($in['week'] ?? '');
      $n = [];
      foreach (['stars', 'wins', 'freed', 'sky'] as $k) $n[$k] = count_in($in[$k] ?? 0, LIMITS[$k]);
      $db->prepare('INSERT INTO cards (racer_id, week, stars, wins, freed, sky) VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE stars = GREATEST(stars, VALUES(stars)), wins = GREATEST(wins, VALUES(wins)),
          freed = GREATEST(freed, VALUES(freed)), sky = GREATEST(sky, VALUES(sky))')
        ->execute([$me['id'], $week, $n['stars'], $n['wins'], $n['freed'], $n['sky']]);
      $db->prepare('UPDATE racers SET name = ?, sign = ?, on_global = ?, level = GREATEST(level, ?), total_stars = GREATEST(total_stars, ?) WHERE id = ?')
        ->execute([clean_name($in['name'] ?? $me['name'], 16), sign($in['sign'] ?? $me['sign']), empty($in['global']) ? 0 : 1,
          max(1, count_in($in['level'] ?? 1, LIMITS['level'])), count_in($in['total'] ?? 0, LIMITS['total']), $me['id']]);
      // The tuning data's anonymous id for this player: their records carry the race name.
      $anon = $in['anon'] ?? '';
      if (anon_ok($anon)) {
        $db->prepare('INSERT INTO players (anon, racer_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE racer_id = VALUES(racer_id)')
          ->execute([$anon, $me['id']]);
      }
      if (random_int(1, 50) === 1) tidy($db);
      reply();

    case 'board': // the global boards and this week's totals
      $me = racer($db, $in);
      reply(['board' => board($db, (int) $me['id'], week($in['week'] ?? ''))]);

    case 'groups':
      $me = racer($db, $in);
      reply(['groups' => groups($db, (int) $me['id'], week($in['week'] ?? ''))]);

    case 'group_peek': // what an invite leads to, before joining it
      limit($db, $salt, 'peek', 60, 3600);
      $g = group_by_code($db, $in['code'] ?? '');
      $st = $db->prepare('SELECT COUNT(*) FROM group_members WHERE group_id = ? AND removed = 0');
      $st->execute([$g['id']]);
      $owner = $db->prepare('SELECT name FROM racers WHERE id = ?');
      $owner->execute([$g['owner_id']]);
      reply(['group' => ['name' => $g['name'], 'members' => (int) $st->fetchColumn(), 'owner' => (string) $owner->fetchColumn()]]);

    case 'group_create':
      $me = racer($db, $in);
      $week = week($in['week'] ?? '');
      if (group_count($db, (int) $me['id']) >= MAX_GROUPS) fail(403, 'too_many_groups');
      $name = clean_name($in['name'] ?? '', 24);
      for ($try = 0; ; $try++) {
        try {
          $db->prepare('INSERT INTO race_groups (code, name, owner_id, members_can_share) VALUES (?, ?, ?, ?)')
            ->execute([new_code(), $name, $me['id'], empty($in['membersCanShare']) ? 0 : 1]);
          break;
        } catch (PDOException $e) {
          if ($try >= 4 || ($e->errorInfo[1] ?? 0) !== 1062) throw $e; // 1062: that code is taken, draw again
        }
      }
      $db->prepare('INSERT INTO group_members (group_id, racer_id) VALUES (?, ?)')->execute([$db->lastInsertId(), $me['id']]);
      reply(['groups' => groups($db, (int) $me['id'], $week)]);

    case 'group_join':
      $me = racer($db, $in);
      $week = week($in['week'] ?? '');
      limit($db, $salt, 'join_group:' . $me['id'], 20, 3600);
      $g = group_by_code($db, $in['code'] ?? '');
      $st = $db->prepare('SELECT removed FROM group_members WHERE group_id = ? AND racer_id = ?');
      $st->execute([$g['id'], $me['id']]);
      $was = $st->fetchColumn();
      if ($was !== false && (int) $was === 1) fail(403, 'removed');
      if ($was === false) {
        if (group_count($db, (int) $me['id']) >= MAX_GROUPS) fail(403, 'too_many_groups');
        $st = $db->prepare('SELECT COUNT(*) FROM group_members WHERE group_id = ? AND removed = 0');
        $st->execute([$g['id']]);
        if ((int) $st->fetchColumn() >= MAX_MEMBERS) fail(403, 'group_full');
        $db->prepare('INSERT INTO group_members (group_id, racer_id) VALUES (?, ?)')->execute([$g['id'], $me['id']]);
      }
      reply(['groups' => groups($db, (int) $me['id'], $week), 'joined' => (int) $g['id']]);

    case 'group_leave':
      $me = racer($db, $in);
      $g = group_of($db, $in['group'] ?? 0, (int) $me['id']);
      if ((int) $g['owner_id'] === (int) $me['id']) fail(400, 'owner_cannot_leave'); // the owner deletes it instead
      $db->prepare('DELETE FROM group_members WHERE group_id = ? AND racer_id = ?')->execute([$g['id'], $me['id']]);
      reply(['groups' => groups($db, (int) $me['id'], week($in['week'] ?? ''))]);

    case 'group_remove': // owner only: take a member out, for good
      $me = racer($db, $in);
      $g = owned($db, $in['group'] ?? 0, (int) $me['id']);
      $who = filter_var($in['racer'] ?? null, FILTER_VALIDATE_INT);
      if (!$who || $who === (int) $me['id']) fail(400, 'bad_member');
      $db->prepare('UPDATE group_members SET removed = 1 WHERE group_id = ? AND racer_id = ?')->execute([$g['id'], $who]);
      reply(['groups' => groups($db, (int) $me['id'], week($in['week'] ?? ''))]);

    case 'group_settings': // owner only: the name, and whether members may share the invite
      $me = racer($db, $in);
      $g = owned($db, $in['group'] ?? 0, (int) $me['id']);
      $name = array_key_exists('name', $in) ? clean_name($in['name'], 24) : $g['name'];
      $share = array_key_exists('membersCanShare', $in) ? (empty($in['membersCanShare']) ? 0 : 1) : (int) $g['members_can_share'];
      $db->prepare('UPDATE race_groups SET name = ?, members_can_share = ? WHERE id = ?')->execute([$name, $share, $g['id']]);
      reply(['groups' => groups($db, (int) $me['id'], week($in['week'] ?? ''))]);

    case 'group_code': // owner only: a new invite code; the old one stops working
      $me = racer($db, $in);
      $g = owned($db, $in['group'] ?? 0, (int) $me['id']);
      for ($try = 0; ; $try++) {
        try {
          $db->prepare('UPDATE race_groups SET code = ? WHERE id = ?')->execute([new_code(), $g['id']]);
          break;
        } catch (PDOException $e) {
          if ($try >= 4 || ($e->errorInfo[1] ?? 0) !== 1062) throw $e;
        }
      }
      reply(['groups' => groups($db, (int) $me['id'], week($in['week'] ?? ''))]);

    case 'group_delete': // owner only
      $me = racer($db, $in);
      $g = owned($db, $in['group'] ?? 0, (int) $me['id']);
      $db->prepare('DELETE FROM race_groups WHERE id = ?')->execute([$g['id']]);
      reply(['groups' => groups($db, (int) $me['id'], week($in['week'] ?? ''))]);

    case 'tuning_read': // the tuning data's views, read-only, for whoever holds the read key (tools/tuning.js)
      limit($db, $salt, 'tuning_read', 120, 3600);
      tuning_reader($in);
      $view = (string) ($in['view'] ?? '');
      if (!in_array($view, TUNING_VIEWS, true)) fail(400, 'bad_view');
      $offset = min(10000000, max(0, (int) ($in['offset'] ?? 0)));
      $where = '';
      $args = [];
      $since = (string) ($in['since'] ?? '');
      if ($view === 'play_log' && $since !== '') {
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $since)) fail(400, 'bad_since');
        $where = ' WHERE played_at >= ?';
        $args[] = $since;
      }
      // A fixed order, so asking again with offset picks up where the last page ended.
      $order = $view === 'play_log' ? ' ORDER BY played_at, player, mode, level, code, ended, seconds, score, casts_used' : '';
      $st = $db->prepare('SELECT * FROM ' . $view . $where . $order . ' LIMIT ' . TUNING_PAGE . ' OFFSET ' . $offset);
      $st->execute($args);
      $rows = $st->fetchAll();
      reply(['view' => $view, 'rows' => $rows, 'more' => count($rows) === TUNING_PAGE]);

    case 'tune': // tuning data, anonymous: see "Tuning data" in schema.sql
      limit($db, $salt, 'tune', 120, 3600);
      $lists = [];
      foreach (TUNE_BATCH as $k => $max) {
        $list = $in[$k] ?? [];
        if (!is_array($list) || count($list) > $max) fail(400, 'bad_tuning');
        $lists[$k] = array_values($list);
      }
      // The players these records are from (a phone has a few at most).
      $anons = [];
      foreach ($lists as $list) foreach ($list as $x) if (is_array($x) && anon_ok($x['a'] ?? null)) $anons[$x['a']] = true;
      if (count($anons) > 12) fail(400, 'bad_tuning');
      $seen = $db->prepare('INSERT INTO players (anon) VALUES (?) ON DUPLICATE KEY UPDATE last_seen = NOW()');
      foreach (array_keys($anons) as $a) $seen->execute([$a]);
      $saved = array_fill_keys(array_keys(TUNE_BATCH), 0);
      $st = $db->prepare('UPDATE players SET level = ?, stars = ?, stardust = ?, powerups = ?, device = ?, installed = ?, version = ? WHERE anon = ?');
      foreach ($lists['snapshots'] as $x) {
        $row = snapshot_row($x);
        if ($row === null) continue;
        $st->execute($row);
        $saved['snapshots']++;
      }
      $st = $db->prepare('INSERT INTO attempts (anon, attempt_key, played_at, version, mode, level, code, difficulty, layout, objective, ended, replay,
          stars, score, casts_allowed, casts_used, casts_left, orbs_left, familiars_left, continues, powerups, seconds, best_combo, skill_shots)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE played_at = VALUES(played_at), ended = VALUES(ended), stars = VALUES(stars), score = VALUES(score),
          casts_used = VALUES(casts_used), casts_left = VALUES(casts_left), orbs_left = VALUES(orbs_left),
          familiars_left = VALUES(familiars_left), continues = VALUES(continues), powerups = VALUES(powerups), seconds = VALUES(seconds),
          best_combo = VALUES(best_combo), skill_shots = VALUES(skill_shots)');
      foreach ($lists['attempts'] as $x) {
        $row = attempt_row($x);
        if ($row === null) continue; // one odd record doesn't hold up the rest
        $st->execute($row);
        $saved['attempts']++;
      }
      // A day's totals arrive whole and only grow: the larger is kept.
      $st = $db->prepare('INSERT INTO daily_counts (anon, day, kind, what, total, times) VALUES (?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE total = GREATEST(total, VALUES(total)), times = GREATEST(times, VALUES(times))');
      foreach ($lists['counts'] as $x) {
        $row = count_row($x);
        if ($row === null) continue;
        $st->execute($row);
        $saved['counts']++;
      }
      $st = $db->prepare('INSERT INTO errors (day, hash, version, message, source, stack, screen, device, anon, hits)
        VALUES (CURDATE(), ?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE hits = hits + VALUES(hits), last_at = NOW()');
      foreach ($lists['errors'] as $x) {
        $row = error_row($x);
        if ($row === null) continue;
        $st->execute($row);
        $saved['errors']++;
      }
      reply(['saved' => $saved]);

    case 'tune_forget': // delete one anonymous player's tuning data (knowing the id is the key)
      limit($db, $salt, 'tune_forget', 30, 3600);
      $anon = $in['a'] ?? '';
      if (!anon_ok($anon)) fail(400, 'bad_tuning');
      $db->prepare('DELETE FROM errors WHERE anon = ?')->execute([$anon]);
      $db->prepare('DELETE FROM players WHERE anon = ?')->execute([$anon]);
      reply();

    case 'forget': // leave the race: every row about this racer goes, with the groups it owns
      $me = racer($db, $in);
      $db->prepare('DELETE FROM racers WHERE id = ?')->execute([$me['id']]);
      reply();

    case 'pass': // a race pass for an export: one at a time, so a new one ends the last
      $me = racer($db, $in);
      limit($db, $salt, 'pass', 30, 3600);
      $pass = bin2hex(random_bytes(24));
      $db->prepare('UPDATE racers SET pass_hash = ?, pass_until = NOW() + INTERVAL ' . PASS_DAYS . ' DAY WHERE id = ?')
        ->execute([hash('sha256', $pass), $me['id']]);
      reply(['pass' => $pass, 'days' => PASS_DAYS]);

    case 'pass_claim': // the new device takes over the racer: its key in, and the old key stops working
      limit($db, $salt, 'pass_claim', 30, 3600);
      $id = filter_var($in['id'] ?? null, FILTER_VALIDATE_INT);
      $pass = $in['pass'] ?? '';
      $key = $in['key'] ?? ''; // the new device's own key, made there
      if (!$id || !is_string($pass) || !is_string($key) || !preg_match('/^[0-9a-f]{48}$/', $pass) || !preg_match('/^[0-9a-f]{48}$/', $key)) fail(400, 'bad_pass');
      // One statement, so of two devices claiming at once only one gets it.
      // moved_hash is set before key_hash changes (assignments run in order).
      $st = $db->prepare('UPDATE racers SET moved_hash = key_hash, moved_at = NOW(), key_hash = ?, pass_hash = NULL, pass_until = NULL, seen_at = NOW()
        WHERE id = ? AND pass_hash = ? AND pass_until > NOW()');
      $st->execute([hash('sha256', $key), $id, hash('sha256', $pass)]);
      if ($st->rowCount() !== 1) {
        $st = $db->prepare('SELECT key_hash, pass_hash FROM racers WHERE id = ?');
        $st->execute([$id]);
        $r = $st->fetch();
        if (!$r) fail(410, 'pass_gone'); // they left the race
        // Asked again by the device that has it (the first answer was lost on the way): it's theirs.
        if (!hash_equals($r['key_hash'], hash('sha256', $key))) {
          fail(409, $r['pass_hash'] !== null && hash_equals($r['pass_hash'], hash('sha256', $pass)) ? 'pass_expired' : 'pass_used');
        }
      }
      // This week's card as the server has it: the old device may have added
      // to it since the export. (Checked quietly: the claim has gone through.)
      $week = $in['week'] ?? '';
      $card = null;
      if (is_string($week) && preg_match('/^\d{4}-W\d{2}$/', $week)) {
        $st = $db->prepare('SELECT stars, wins, freed, sky FROM cards WHERE racer_id = ? AND week = ?');
        $st->execute([$id, $week]);
        $card = $st->fetch() ?: null;
      }
      reply(['card' => $card ? array_map('intval', $card) : null]);

    default:
      fail(404, 'no_route');
  }
}

// ---------- Boards ----------

// Everyone's top racers this week (stars, the Weekly Sky) and of all time
// (Star Map level), this racer's place on each, and the week's totals.
function board(PDO $db, int $me, string $week): array {
  $shown = 'r.on_global = 1 AND r.hidden = 0';
  $out = [];
  foreach (['stars', 'sky'] as $col) {
    $st = $db->prepare("SELECT r.id, r.name, r.sign, c.$col AS value FROM cards c JOIN racers r ON r.id = c.racer_id
      WHERE c.week = ? AND c.$col > 0 AND $shown ORDER BY c.$col DESC, c.updated_at ASC, r.id ASC LIMIT " . BOARD_SIZE);
    $st->execute([$week]);
    $mine = $db->prepare("SELECT c.$col FROM cards c WHERE c.racer_id = ? AND c.week = ?");
    $mine->execute([$me, $week]);
    $value = (int) $mine->fetchColumn();
    $rank = null;
    if ($value > 0 && shown($db, $me)) {
      $above = $db->prepare("SELECT COUNT(*) FROM cards c JOIN racers r ON r.id = c.racer_id WHERE c.week = ? AND c.$col > ? AND $shown");
      $above->execute([$week, $value]);
      $rank = (int) $above->fetchColumn() + 1;
    }
    $out[$col] = ['top' => rows($st->fetchAll(), $me), 'you' => ['value' => $value, 'rank' => $rank]];
  }
  // The Star Map: furthest level, among racers seen in the last 90 days.
  $recent = 'r.seen_at > NOW() - INTERVAL 90 DAY';
  $st = $db->query("SELECT r.id, r.name, r.sign, r.level AS value FROM racers r WHERE $shown AND $recent
    ORDER BY r.level DESC, r.total_stars DESC, r.id ASC LIMIT " . BOARD_SIZE);
  $mine = $db->prepare('SELECT level FROM racers WHERE id = ?');
  $mine->execute([$me]);
  $level = (int) $mine->fetchColumn();
  $rank = null;
  if (shown($db, $me)) {
    $above = $db->prepare("SELECT COUNT(*) FROM racers r WHERE $shown AND $recent AND r.level > ?");
    $above->execute([$level]);
    $rank = (int) $above->fetchColumn() + 1;
  }
  $out['level'] = ['top' => rows($st->fetchAll(), $me), 'you' => ['value' => $level, 'rank' => $rank]];

  $st = $db->prepare('SELECT COUNT(*) AS racers, COALESCE(SUM(stars), 0) AS stars, COALESCE(SUM(wins), 0) AS wins, COALESCE(SUM(freed), 0) AS freed FROM cards WHERE week = ?');
  $st->execute([$week]);
  $totals = array_map('intval', $st->fetch());
  $totals['allTime'] = (int) $db->query('SELECT COUNT(*) FROM racers')->fetchColumn();
  $out['totals'] = $totals;
  $out['week'] = $week;
  return $out;
}

function shown(PDO $db, int $me): bool {
  $st = $db->prepare('SELECT on_global = 1 AND hidden = 0 FROM racers WHERE id = ?');
  $st->execute([$me]);
  return (bool) $st->fetchColumn();
}

function rows(array $rows, int $me): array {
  $out = [];
  foreach ($rows as $i => $r) {
    $out[] = ['rank' => $i + 1, 'id' => (int) $r['id'], 'name' => $r['name'], 'sign' => $r['sign'], 'value' => (int) $r['value'], 'you' => (int) $r['id'] === $me];
  }
  return $out;
}

// Every group this racer is in, with each member's week and last week's.
// The invite code is only given to those allowed to share it.
function groups(PDO $db, int $me, string $week): array {
  $last = shift_week($week, -1);
  $st = $db->prepare('SELECT g.* FROM race_groups g JOIN group_members m ON m.group_id = g.id
    WHERE m.racer_id = ? AND m.removed = 0 ORDER BY m.joined_at ASC, g.id ASC');
  $st->execute([$me]);
  $members = $db->prepare('SELECT r.id, r.name, r.sign, r.level,
      COALESCE(c.stars, 0) AS stars, COALESCE(c.wins, 0) AS wins, COALESCE(c.freed, 0) AS freed, COALESCE(c.sky, 0) AS sky,
      COALESCE(l.stars, 0) AS last_stars, COALESCE(l.sky, 0) AS last_sky
    FROM group_members m JOIN racers r ON r.id = m.racer_id
    LEFT JOIN cards c ON c.racer_id = r.id AND c.week = ?
    LEFT JOIN cards l ON l.racer_id = r.id AND l.week = ?
    WHERE m.group_id = ? AND m.removed = 0 ORDER BY m.joined_at ASC, r.id ASC');
  $out = [];
  foreach ($st->fetchAll() as $g) {
    $owner = (int) $g['owner_id'] === $me;
    $members->execute([$week, $last, $g['id']]);
    $list = [];
    foreach ($members->fetchAll() as $m) {
      $list[] = [
        'id' => (int) $m['id'], 'name' => $m['name'], 'sign' => $m['sign'], 'level' => (int) $m['level'],
        'stars' => (int) $m['stars'], 'wins' => (int) $m['wins'], 'freed' => (int) $m['freed'], 'sky' => (int) $m['sky'],
        'lastStars' => (int) $m['last_stars'], 'lastSky' => (int) $m['last_sky'],
        'you' => (int) $m['id'] === $me, 'owner' => (int) $m['id'] === (int) $g['owner_id'],
      ];
    }
    $out[] = [
      'id' => (int) $g['id'], 'name' => $g['name'], 'owner' => $owner,
      'membersCanShare' => (bool) $g['members_can_share'],
      'code' => $owner || $g['members_can_share'] ? $g['code'] : null,
      'members' => $list,
    ];
  }
  return $out;
}

function group_count(PDO $db, int $me): int {
  $st = $db->prepare('SELECT COUNT(*) FROM group_members WHERE racer_id = ? AND removed = 0');
  $st->execute([$me]);
  return (int) $st->fetchColumn();
}

function group_by_code(PDO $db, $code): array {
  $code = is_string($code) ? strtoupper(trim($code)) : '';
  if (!preg_match('/^[' . CODE_ALPHABET . ']{6}$/', $code)) fail(400, 'bad_code');
  $st = $db->prepare('SELECT * FROM race_groups WHERE code = ?');
  $st->execute([$code]);
  $g = $st->fetch();
  if (!$g) fail(404, 'no_group');
  return $g;
}

// A group this racer is in.
function group_of(PDO $db, $id, int $me): array {
  $st = $db->prepare('SELECT g.* FROM race_groups g JOIN group_members m ON m.group_id = g.id WHERE g.id = ? AND m.racer_id = ? AND m.removed = 0');
  $st->execute([(int) filter_var($id, FILTER_VALIDATE_INT), $me]);
  $g = $st->fetch();
  if (!$g) fail(404, 'no_group');
  return $g;
}

// A group this racer owns.
function owned(PDO $db, $id, int $me): array {
  $g = group_of($db, $id, $me);
  if ((int) $g['owner_id'] !== $me) fail(403, 'not_owner');
  return $g;
}

function new_code(): string {
  $s = '';
  for ($i = 0; $i < 6; $i++) $s .= CODE_ALPHABET[random_int(0, strlen(CODE_ALPHABET) - 1)];
  return $s;
}

// ---------- Who is calling ----------

function racer(PDO $db, array $in): array {
  $id = filter_var($in['id'] ?? null, FILTER_VALIDATE_INT);
  $key = $in['key'] ?? '';
  if (!$id || !is_string($key) || !preg_match('/^[0-9a-f]{48}$/', $key)) fail(401, 'unknown_racer');
  $st = $db->prepare('SELECT * FROM racers WHERE id = ?');
  $st->execute([$id]);
  $r = $st->fetch();
  if (!$r || !hash_equals($r['key_hash'], hash('sha256', $key))) {
    // The key of a device this racer moved away from: it can say so.
    $moved = $r && ($r['moved_hash'] ?? null) !== null && hash_equals($r['moved_hash'], hash('sha256', $key));
    fail(401, $moved ? 'moved' : 'unknown_racer');
  }
  $db->prepare('UPDATE racers SET seen_at = NOW() WHERE id = ? AND seen_at < NOW() - INTERVAL 1 HOUR')->execute([$id]);
  $r['id'] = (int) $r['id'];
  return $r;
}

// At most $max calls per $seconds from one address, for one kind of call.
function limit(PDO $db, string $salt, string $what, int $max, int $seconds): void {
  $bucket = hash('sha256', $salt . '|' . $what . '|' . ($_SERVER['REMOTE_ADDR'] ?? ''));
  $window = intdiv(time(), $seconds) * $seconds;
  $db->prepare('INSERT INTO rate_limits (bucket, window_start, hits) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE hits = hits + 1')
    ->execute([$bucket, $window]);
  $st = $db->prepare('SELECT hits FROM rate_limits WHERE bucket = ? AND window_start = ?');
  $st->execute([$bucket, $window]);
  if ((int) $st->fetchColumn() > $max) fail(429, 'slow_down');
}

// Old weeks and old rate-limit counts go now and then.
function tidy(PDO $db): void {
  $db->exec('DELETE FROM cards WHERE updated_at < NOW() - INTERVAL 120 DAY');
  $db->exec('DELETE FROM rate_limits WHERE window_start < UNIX_TIMESTAMP() - 86400');
  $db->exec('DELETE FROM errors WHERE day < CURDATE() - INTERVAL 180 DAY');
}

// ---------- Checking what was sent ----------

// Letters (any alphabet), digits, spaces and . ' - only, 1 to $max characters.
function clean_name($s, int $max): string {
  $s = is_string($s) ? trim(preg_replace('/\s+/u', ' ', $s) ?? '') : '';
  $length = function_exists('mb_strlen') ? mb_strlen($s) : (int) preg_match_all('/./us', $s);
  if ($s === '' || $length > $max || !preg_match("/^[\\p{L}\\p{N} .'\\-]+$/u", $s)) fail(400, 'bad_name');
  return $s;
}

function sign($s): string {
  if (!is_string($s) || !in_array($s, SIGNS, true)) fail(400, 'bad_sign');
  return $s;
}

function count_in($n, int $max): int {
  if (is_float($n) && floor($n) === $n) $n = (int) $n;
  if (!is_int($n) || $n < 0 || $n > $max) fail(400, 'bad_number');
  return $n;
}

// ---------- Checking tuning data ----------
// Each takes one record as the phone sent it and gives its row, or null if
// anything in it is off.

function anon_ok($a): bool {
  return is_string($a) && preg_match('/^[A-Za-z0-9]{16}$/', $a) === 1;
}

// A whole number from 0 to $max, or null.
function whole($v, int $max): ?int {
  if (is_float($v) && floor($v) === $v) $v = (int) $v;
  return is_int($v) && $v >= 0 && $v <= $max ? $v : null;
}

// A short lower-case word, like 'static' or 'won'.
function word($v, int $max = 12): ?string {
  return is_string($v) && preg_match('/^[a-z]{1,' . $max . '}$/', $v) ? $v : null;
}

function version_ok($v): ?string {
  return is_string($v) && preg_match('/^[A-Za-z0-9.\-]{1,12}$/', $v) ? $v : null;
}

// Plain text for a column: no control characters, at most $max characters.
function text($v, int $max): string {
  $s = is_string($v) ? (preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $v) ?? '') : '';
  return function_exists('mb_substr') ? mb_substr($s, 0, $max) : substr($s, 0, $max);
}

// A day by the player's calendar ('2026-12-06'), no more than 60 days old.
function day_ok($d): ?string {
  if (!is_string($d) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $d)) return null;
  $t = strtotime($d . ' 12:00:00 UTC');
  return $t !== false && $t > time() - 61 * 86400 && $t < time() + 2 * 86400 ? $d : null;
}

function attempt_row($p): ?array {
  if (!is_array($p) || !anon_ok($p['a'] ?? null)) return null;
  $key = $p['k'] ?? null;
  if (!is_string($key) || !preg_match('/^[A-Za-z0-9]{10}$/', $key)) return null;
  // When it ended, by the phone's clock: no more than 60 days old, nor a day ahead.
  $at = whole($p['at'] ?? null, PHP_INT_MAX);
  $tz = $p['tz'] ?? null;
  if ($at === null || !is_int($tz) || $tz < -840 || $tz > 840) return null;
  $at = intdiv($at, 1000);
  if ($at < time() - 60 * 86400 || $at > time() + 86400) return null;
  $version = version_ok($p['v'] ?? null);
  $mode = $p['mode'] ?? null;
  $level = $code = $difficulty = null;
  if ($mode === 'campaign') {
    $level = whole($p['level'] ?? null, LIMITS['level']);
    if (!$level) return null;
  } elseif ($mode === 'forge') {
    $code = $p['code'] ?? null;
    $difficulty = word($p['difficulty'] ?? null);
    if (!is_string($code) || !preg_match('/^[A-Z0-9]{1,8}$/', $code) || $difficulty === null) return null;
  } else {
    return null;
  }
  $layout = word($p['layout'] ?? null);
  $objective = word($p['objective'] ?? null);
  $ended = word($p['ended'] ?? null);
  $n = [];
  foreach (['stars' => 3, 'score' => LIMITS['sky'], 'allowed' => 999, 'used' => 999, 'left' => 999, 'orbsLeft' => 9999,
    'familiarsLeft' => 9999, 'continues' => 99, 'powerups' => 999, 'secs' => 86400] as $k => $max) {
    $n[$k] = whole($p[$k] ?? null, $max);
    if ($n[$k] === null) return null;
  }
  // From v14; older phones don't send them.
  foreach (['bestCombo' => 99, 'skillShots' => 255] as $k => $max) $n[$k] = whole($p[$k] ?? 0, $max) ?? 0;
  if ($version === null || $layout === null || $objective === null || $ended === null || !is_bool($p['replay'] ?? null)) return null;
  return [$p['a'], $key, gmdate('Y-m-d H:i:s', $at - $tz * 60), $version, $mode, $level, $code, $difficulty, $layout, $objective, $ended,
    $p['replay'] ? 1 : 0, $n['stars'], $n['score'], $n['allowed'], $n['used'], $n['left'], $n['orbsLeft'], $n['familiarsLeft'],
    $n['continues'], $n['powerups'], $n['secs'], $n['bestCombo'], $n['skillShots']];
}

function count_row($p): ?array {
  if (!is_array($p) || !anon_ok($p['a'] ?? null)) return null;
  $day = day_ok($p['day'] ?? null);
  $kind = $p['kind'] ?? null;
  $what = $p['what'] ?? null;
  $total = whole($p['total'] ?? null, 10000000);
  $times = whole($p['times'] ?? null, 1000000);
  if ($day === null || !in_array($kind, ['earn', 'spend', 'use'], true) || $total === null || $times === null) return null;
  if (!is_string($what) || !preg_match('/^[a-z0-9_]{1,24}(:[a-z0-9_]{1,24})?$/', $what)) return null;
  return [$p['a'], $day, $kind, $what, $total, $times];
}

function snapshot_row($p): ?array {
  if (!is_array($p) || !anon_ok($p['a'] ?? null)) return null;
  $level = whole($p['level'] ?? null, LIMITS['level']);
  $stars = whole($p['stars'] ?? null, LIMITS['total']);
  $dust = whole($p['dust'] ?? null, 100000000);
  $powerups = whole($p['powerups'] ?? null, 60000);
  $version = version_ok($p['v'] ?? null);
  if ($level === null || $stars === null || $dust === null || $powerups === null || $version === null || !is_bool($p['installed'] ?? null)) return null;
  return [max(1, $level), $stars, $dust, $powerups, text($p['device'] ?? '', 40), $p['installed'] ? 1 : 0, $version, $p['a']];
}

function error_row($p): ?array {
  if (!is_array($p)) return null;
  $message = trim(text($p['msg'] ?? '', 300));
  $version = version_ok($p['v'] ?? null);
  $hits = whole($p['n'] ?? null, 100000);
  if ($message === '' || $version === null || !$hits) return null;
  $source = text($p['src'] ?? '', 200);
  $anon = anon_ok($p['a'] ?? null) ? $p['a'] : null;
  $screen = is_string($p['screen'] ?? null) && preg_match('/^[A-Za-z]{0,24}$/', $p['screen']) ? $p['screen'] : '';
  return [sha1($version . '|' . $message . '|' . $source), $version, $message, $source, text($p['stack'] ?? '', 2000), $screen,
    text($p['device'] ?? '', 40), $anon, $hits];
}

// An ISO week ('2026-W49'), no further than a week from the server's own:
// phones in other time zones may be a day ahead or behind.
function week($w): string {
  if (!is_string($w) || !preg_match('/^\d{4}-W\d{2}$/', $w)) fail(400, 'bad_week');
  $now = this_week();
  if (!in_array($w, [shift_week($now, -1), $now, shift_week($now, 1)], true)) fail(400, 'bad_week');
  return $w;
}

function this_week(): string {
  return gmdate('o-\WW');
}

function shift_week(string $week, int $by): string {
  $d = new DateTime('now', new DateTimeZone('UTC'));
  $d->setISODate((int) substr($week, 0, 4), (int) substr($week, 6, 2) + $by);
  return $d->format('o-\WW');
}

// ---------- Plumbing ----------

// Reading the tuning data takes the read key, whose SHA-256 hash is the
// tuning_read_hash setting (tools/tuning.js setup makes one). With no hash
// set, nobody can read it this way.
function tuning_reader(array $in): void {
  global $config;
  $want = strtolower((string) ($config['tuning_read_hash'] ?? ''));
  if (!preg_match('/^[0-9a-f]{64}$/', $want)) fail(403, 'tuning_read_off');
  $key = (string) ($in['key'] ?? '');
  if (strlen($key) < 32 || !hash_equals($want, hash('sha256', $key))) fail(403, 'bad_key');
}

function load_config(): ?array {
  $dir = __DIR__;
  for ($i = 0; $i < 6; $i++) {
    $up = dirname($dir);
    if ($up === $dir) break;
    $dir = $up;
    $file = $dir . '/ib-race-config.php';
    if (@is_file($file)) {
      $c = require $file;
      return is_array($c) ? $c : null;
    }
  }
  return null;
}

function connect(array $c): PDO {
  $db = new PDO(
    'mysql:host=' . ($c['db_host'] ?? 'localhost') . ';dbname=' . ($c['db_name'] ?? '') . ';charset=utf8mb4',
    (string) ($c['db_user'] ?? ''), (string) ($c['db_pass'] ?? ''),
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false]
  );
  $db->exec("SET time_zone = '+00:00'");
  return $db;
}

// Only the game's own addresses may read the replies.
function allow_origin(array $origins): void {
  $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
  if ($origin !== '' && in_array($origin, $origins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
    header('Access-Control-Max-Age: 86400');
    header('Vary: Origin');
  }
}

function reply(array $data = []): void {
  echo json_encode(['ok' => true] + $data, JSON_UNESCAPED_UNICODE);
  exit;
}

function fail(int $status, string $error): void {
  http_response_code($status);
  echo json_encode(['ok' => false, 'error' => $error]);
  exit;
}
