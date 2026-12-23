-- Infinite Bubble: the Star Race database (MySQL 5.7+ or MariaDB 10.3+).
-- Import this once into an empty database, e.g. in cPanel → phpMyAdmin →
-- (your database) → Import. It only creates what isn't there yet and never
-- drops a table, so importing it again after an update is safe: it adds the
-- new tables and refreshes the views, and keeps every row.

-- A racer is one player on one device. There are no passwords: joining gives
-- the device a random key, and only its SHA-256 hash is kept here.
CREATE TABLE IF NOT EXISTS racers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  key_hash CHAR(64) NOT NULL,
  -- A race pass, for moving to another device (an export carries it): its
  -- hash, and when it stops working. One at a time.
  pass_hash CHAR(64) NULL,
  pass_until DATETIME NULL,
  -- The key of the device it last moved away from, which is told 'moved'.
  moved_hash CHAR(64) NULL,
  moved_at DATETIME NULL,
  name VARCHAR(16) NOT NULL,
  sign VARCHAR(12) NOT NULL,
  -- 0: the player chose to race only in their groups.
  on_global TINYINT(1) NOT NULL DEFAULT 1,
  -- Set to 1 by hand to take a name off the global board (it still shows in
  -- the player's own groups).
  hidden TINYINT(1) NOT NULL DEFAULT 0,
  level INT UNSIGNED NOT NULL DEFAULT 1,
  total_stars INT UNSIGNED NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY board_level (on_global, hidden, level)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- The race pass came in v18. A table from before needs it added once
-- (importing this file again doesn't change a table that exists), before
-- the v18 server/race/index.php goes up:
--   ALTER TABLE racers
--     ADD COLUMN pass_hash CHAR(64) NULL AFTER key_hash,
--     ADD COLUMN pass_until DATETIME NULL AFTER pass_hash,
--     ADD COLUMN moved_hash CHAR(64) NULL AFTER pass_until,
--     ADD COLUMN moved_at DATETIME NULL AFTER moved_hash;

-- One row per racer per week ('2026-W49': ISO weeks, Monday to Sunday).
-- The counts only grow during a week, so the server keeps the larger of what
-- it has and what it is sent.
CREATE TABLE IF NOT EXISTS cards (
  racer_id INT UNSIGNED NOT NULL,
  week CHAR(8) NOT NULL,
  stars INT UNSIGNED NOT NULL DEFAULT 0,
  wins INT UNSIGNED NOT NULL DEFAULT 0,
  freed INT UNSIGNED NOT NULL DEFAULT 0,
  sky INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (racer_id, week),
  KEY week_stars (week, stars),
  KEY week_sky (week, sky),
  CONSTRAINT cards_racer FOREIGN KEY (racer_id) REFERENCES racers (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A group of friends, joined with its invite code. Its owner decides whether
-- members may share the invite, and can remove members.
CREATE TABLE IF NOT EXISTS race_groups (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code CHAR(6) NOT NULL,
  name VARCHAR(24) NOT NULL,
  owner_id INT UNSIGNED NOT NULL,
  members_can_share TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY code (code),
  CONSTRAINT groups_owner FOREIGN KEY (owner_id) REFERENCES racers (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Who is in which group. A member the owner removed keeps a row with
-- removed = 1, so the old invite can't bring them back.
CREATE TABLE IF NOT EXISTS group_members (
  group_id INT UNSIGNED NOT NULL,
  racer_id INT UNSIGNED NOT NULL,
  removed TINYINT(1) NOT NULL DEFAULT 0,
  joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (group_id, racer_id),
  KEY racer (racer_id),
  CONSTRAINT members_group FOREIGN KEY (group_id) REFERENCES race_groups (id) ON DELETE CASCADE,
  CONSTRAINT members_racer FOREIGN KEY (racer_id) REFERENCES racers (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Calls counted per address (hashed) and time window, to slow down abuse.
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket CHAR(64) NOT NULL,
  window_start INT UNSIGNED NOT NULL,
  hits INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, window_start)
) ENGINE=InnoDB DEFAULT CHARSET=ascii;

-- ---------- Tuning data (js/tuning.js) ----------
-- How the game really plays, to balance and fix it, from every phone that
-- has it on (Settings). Anonymous: a player is a random id made on their
-- phone. A racer's id is linked to their race name while they race; when
-- they leave the race the link goes and the numbers stay, without a name.
-- To delete everything from one player, delete their row in players.

-- An early draft's table (never used): gone.
DROP TABLE IF EXISTS plays;

-- One row per player, with their progress when last seen.
CREATE TABLE IF NOT EXISTS players (
  anon CHAR(16) NOT NULL, -- the random id
  racer_id INT UNSIGNED NULL, -- their Star Race name, while they race
  first_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  level INT UNSIGNED NOT NULL DEFAULT 1, -- furthest level open on the Star Map
  stars INT UNSIGNED NOT NULL DEFAULT 0,
  stardust INT UNSIGNED NOT NULL DEFAULT 0, -- held
  powerups SMALLINT UNSIGNED NOT NULL DEFAULT 0, -- held
  device VARCHAR(40) NOT NULL DEFAULT '', -- e.g. 'Android · Chrome 131 · phone'
  installed TINYINT(1) NOT NULL DEFAULT 0, -- playing from the installed app
  version VARCHAR(12) NOT NULL DEFAULT '', -- the game's release
  PRIMARY KEY (anon),
  KEY racer (racer_id),
  CONSTRAINT players_racer FOREIGN KEY (racer_id) REFERENCES racers (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row for each attempt at a level: won, lost or quit. A lost level
-- that's continued updates its row.
CREATE TABLE IF NOT EXISTS attempts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  anon CHAR(16) NOT NULL,
  attempt_key CHAR(10) NOT NULL, -- the attempt, as the phone named it
  played_at DATETIME NOT NULL, -- when it ended, by the player's own clock
  version VARCHAR(12) NOT NULL,
  mode VARCHAR(8) NOT NULL, -- campaign | forge
  level INT UNSIGNED NULL, -- campaign: the level number
  code VARCHAR(8) NULL, -- forge: the cosmic code
  difficulty VARCHAR(12) NULL, -- forge: the difficulty
  layout VARCHAR(12) NOT NULL, -- static | reveal
  objective VARCHAR(12) NOT NULL, -- clear | rescue
  ended VARCHAR(10) NOT NULL, -- won | shots (out of casts) | danger (orbs reached the bottom) | quit
  replay TINYINT(1) NOT NULL, -- 1: a campaign level the player had already beaten
  stars TINYINT UNSIGNED NOT NULL,
  score INT UNSIGNED NOT NULL,
  casts_allowed SMALLINT UNSIGNED NOT NULL, -- the level's casts
  casts_used SMALLINT UNSIGNED NOT NULL, -- casts spent (powerups launch free)
  casts_left SMALLINT UNSIGNED NOT NULL, -- on a win: before the celebration spends them
  orbs_left SMALLINT UNSIGNED NOT NULL, -- on a loss or quit: how far from done
  familiars_left SMALLINT UNSIGNED NOT NULL, -- likewise, on rescue levels
  continues TINYINT UNSIGNED NOT NULL, -- times the player paid stardust to keep going
  powerups SMALLINT UNSIGNED NOT NULL, -- powerups used
  seconds MEDIUMINT UNSIGNED NOT NULL, -- time spent playing (not paused or watching)
  best_combo TINYINT UNSIGNED NOT NULL DEFAULT 0, -- the highest combo multiplier reached, x1 to x5 (from v14; 0 before)
  skill_shots TINYINT UNSIGNED NOT NULL DEFAULT 0, -- casts threaded through a gap (from v14; 0 before)
  received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY attempt (anon, attempt_key),
  KEY campaign (mode, level),
  KEY played (played_at),
  CONSTRAINT attempts_player FOREIGN KEY (anon) REFERENCES players (anon) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- best_combo and skill_shots came in v14. A table from before needs them added
-- once (importing this file again doesn't change a table that exists), before
-- the v14 server/race/index.php goes up:
--   ALTER TABLE attempts
--     ADD COLUMN best_combo TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER seconds,
--     ADD COLUMN skill_shots TINYINT UNSIGNED NOT NULL DEFAULT 0 AFTER best_combo;

-- Per player and day (their own calendar):
--   kind 'earn' / 'spend': stardust, what = where from or what for
--     earn: win:campaign, win:forge, win:weekly_sky, first_win, sky_bonus, star_chest,
--           together_chest, festival, grimoire, moon_task, moon_tasks_bonus, fortune
--     spend: lives, continue, powerup:<id> (shop), level_powerup:<id> (brewed mid-level)
--   kind 'use': a part of the game, what = session, screen:<name>, play:campaign,
--     play:forge, play:weekly_sky, powerup:<id>, theme:<id>, fortune, moon_task,
--     grimoire, settings, how_to_play, out_of_lives
CREATE TABLE IF NOT EXISTS daily_counts (
  anon CHAR(16) NOT NULL,
  day DATE NOT NULL,
  kind VARCHAR(5) NOT NULL,
  what VARCHAR(40) NOT NULL,
  total INT UNSIGNED NOT NULL, -- stardust, or uses
  times INT UNSIGNED NOT NULL, -- how many times
  PRIMARY KEY (anon, day, kind, what),
  KEY what (kind, what),
  CONSTRAINT counts_player FOREIGN KEY (anon) REFERENCES players (anon) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Script errors on players' phones: one row per error a day, counted.
CREATE TABLE IF NOT EXISTS errors (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  day DATE NOT NULL,
  hash CHAR(40) NOT NULL, -- of the release, message and place
  version VARCHAR(12) NOT NULL,
  message VARCHAR(300) NOT NULL,
  source VARCHAR(200) NOT NULL, -- file:line:column
  stack TEXT NOT NULL,
  screen VARCHAR(24) NOT NULL, -- where the game was
  device VARCHAR(40) NOT NULL,
  anon CHAR(16) NULL, -- the first player it happened to
  hits INT UNSIGNED NOT NULL DEFAULT 0,
  first_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY one_a_day (day, hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------- Views: the tuning data, ready to read ----------
-- In phpMyAdmin they're listed with the tables. Click a column name to sort;
-- Export saves any of them as CSV. A player shows as their race name, or as
-- # and the start of their random id.

-- Every attempt at a level.
CREATE OR REPLACE VIEW play_log AS
SELECT a.played_at, COALESCE(r.name, CONCAT('#', LEFT(a.anon, 6))) AS player, a.mode, a.level, a.code, a.difficulty,
  a.layout, a.objective, a.ended, a.replay, a.stars, a.score, a.casts_allowed, a.casts_used, a.casts_left,
  a.orbs_left, a.familiars_left, a.continues, a.powerups, a.best_combo, a.skill_shots, a.seconds, a.version
FROM attempts a JOIN players p ON p.anon = a.anon LEFT JOIN racers r ON r.id = p.racer_id;

-- One row per campaign level: how hard it plays. first_try_win_pct counts
-- only attempts at levels the player hadn't beaten yet. The combo columns
-- count wins from v14 on (older phones didn't send them): combo_on_win is the
-- average best combo, max_combo_pct the share of wins that reached the x5 cap
-- (Scoring.COMBO_MAX in js/solver.js), skill_shots_on_win the average skill shots.
CREATE OR REPLACE VIEW level_summary AS
SELECT level, MAX(casts_allowed) AS casts_allowed, COUNT(*) AS attempts, COUNT(DISTINCT anon) AS players,
  SUM(ended = 'won') AS wins, ROUND(100 * AVG(ended = 'won')) AS win_pct,
  ROUND(100 * AVG(CASE WHEN replay = 0 THEN ended = 'won' END)) AS first_try_win_pct,
  SUM(ended = 'quit') AS quits,
  ROUND(AVG(CASE WHEN ended = 'won' THEN casts_used END), 1) AS casts_to_win,
  ROUND(AVG(CASE WHEN ended = 'won' THEN casts_left END), 1) AS casts_left_on_win,
  ROUND(AVG(CASE WHEN ended = 'won' THEN stars END), 2) AS stars_on_win,
  ROUND(AVG(CASE WHEN ended = 'won' AND CAST(SUBSTRING(version, 2) AS UNSIGNED) >= 14 THEN best_combo END), 1) AS combo_on_win,
  ROUND(100 * AVG(CASE WHEN ended = 'won' AND CAST(SUBSTRING(version, 2) AS UNSIGNED) >= 14 THEN best_combo >= 5 END)) AS max_combo_pct,
  ROUND(AVG(CASE WHEN ended = 'won' AND CAST(SUBSTRING(version, 2) AS UNSIGNED) >= 14 THEN skill_shots END), 1) AS skill_shots_on_win,
  ROUND(AVG(CASE WHEN ended <> 'won' THEN orbs_left END), 1) AS orbs_left_on_loss,
  ROUND(AVG(continues), 2) AS continues, ROUND(AVG(seconds)) AS seconds, MAX(played_at) AS last_played
FROM attempts WHERE mode = 'campaign' GROUP BY level;

-- Star Forge, by difficulty and kind of level, with the same combo columns.
CREATE OR REPLACE VIEW forge_summary AS
SELECT difficulty, layout, objective, COUNT(*) AS attempts, COUNT(DISTINCT anon) AS players,
  ROUND(100 * AVG(ended = 'won')) AS win_pct, SUM(ended = 'quit') AS quits,
  ROUND(AVG(casts_allowed), 1) AS casts_allowed,
  ROUND(AVG(CASE WHEN ended = 'won' THEN casts_used END), 1) AS casts_to_win,
  ROUND(AVG(CASE WHEN ended = 'won' THEN casts_left END), 1) AS casts_left_on_win,
  ROUND(AVG(CASE WHEN ended = 'won' AND CAST(SUBSTRING(version, 2) AS UNSIGNED) >= 14 THEN best_combo END), 1) AS combo_on_win,
  ROUND(100 * AVG(CASE WHEN ended = 'won' AND CAST(SUBSTRING(version, 2) AS UNSIGNED) >= 14 THEN best_combo >= 5 END)) AS max_combo_pct,
  ROUND(AVG(CASE WHEN ended = 'won' AND CAST(SUBSTRING(version, 2) AS UNSIGNED) >= 14 THEN skill_shots END), 1) AS skill_shots_on_win,
  ROUND(AVG(CASE WHEN ended <> 'won' THEN orbs_left END), 1) AS orbs_left_on_loss,
  ROUND(AVG(continues), 2) AS continues, ROUND(AVG(seconds)) AS seconds
FROM attempts WHERE mode = 'forge' GROUP BY difficulty, layout, objective;

-- Stardust by where it comes from and what it buys. per_player_day: the
-- average on a day a player earned (or spent) it that way.
CREATE OR REPLACE VIEW stardust_sources AS
SELECT kind, what, SUM(total) AS stardust, SUM(times) AS times, COUNT(DISTINCT anon) AS players,
  ROUND(SUM(total) / COUNT(DISTINCT anon, day)) AS per_player_day
FROM daily_counts WHERE kind IN ('earn', 'spend') GROUP BY kind, what;

-- Stardust each day, across everyone.
CREATE OR REPLACE VIEW stardust_by_day AS
SELECT day, COUNT(DISTINCT anon) AS players,
  SUM(CASE WHEN kind = 'earn' THEN total ELSE 0 END) AS earned,
  SUM(CASE WHEN kind = 'spend' THEN total ELSE 0 END) AS spent,
  ROUND(SUM(CASE WHEN kind = 'earn' THEN total ELSE 0 END) / COUNT(DISTINCT anon)) AS earned_per_player
FROM daily_counts GROUP BY day;

-- Which parts of the game get used, and by how many of the players.
CREATE OR REPLACE VIEW feature_use AS
SELECT what AS feature, COUNT(DISTINCT anon) AS players,
  ROUND(100 * COUNT(DISTINCT anon) / (SELECT COUNT(*) FROM players)) AS pct_of_players,
  SUM(total) AS uses, COUNT(DISTINCT anon, day) AS player_days, MAX(day) AS last_used
FROM daily_counts WHERE kind = 'use' GROUP BY what;

-- Each player: how long they've played and how far they've got.
CREATE OR REPLACE VIEW player_summary AS
SELECT COALESCE(r.name, CONCAT('#', LEFT(p.anon, 6))) AS player, p.first_seen, p.last_seen,
  (SELECT COUNT(DISTINCT c.day) FROM daily_counts c WHERE c.anon = p.anon) AS days_played,
  p.level, p.stars, p.stardust, p.powerups,
  (SELECT COUNT(*) FROM attempts a WHERE a.anon = p.anon) AS attempts,
  (SELECT SUM(a.ended = 'won') FROM attempts a WHERE a.anon = p.anon) AS wins,
  p.device, p.installed, p.version
FROM players p LEFT JOIN racers r ON r.id = p.racer_id;

-- Errors, most useful sorted by times or last_day.
CREATE OR REPLACE VIEW error_summary AS
SELECT version, message, source, SUM(hits) AS times, COUNT(*) AS days, MIN(day) AS first_day, MAX(day) AS last_day,
  MAX(screen) AS screen, MAX(device) AS device, MAX(stack) AS stack
FROM errors GROUP BY version, message, source;
