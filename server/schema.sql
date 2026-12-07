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

-- Level records, for balancing the levels: one row for each attempt at a
-- level (won, lost or quit) by a racer, sent by their phone. A lost level
-- that's continued updates its row. Leaving the race deletes a racer's rows.
CREATE TABLE IF NOT EXISTS plays (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  racer_id INT UNSIGNED NOT NULL,
  play_key CHAR(10) NOT NULL, -- the attempt, as the phone named it
  played_at DATETIME NOT NULL, -- when it ended, by the player's own clock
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
  received_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY attempt (racer_id, play_key),
  KEY campaign (mode, level),
  KEY played (played_at),
  CONSTRAINT plays_racer FOREIGN KEY (racer_id) REFERENCES racers (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Views for reading the level records: in phpMyAdmin they're listed with the
-- tables. Click a column name to sort; Export saves any of them as CSV.

-- Every attempt, with who played it.
CREATE OR REPLACE VIEW play_log AS
SELECT p.played_at, r.name AS player, p.mode, p.level, p.code, p.difficulty, p.layout, p.objective, p.ended, p.replay,
  p.stars, p.score, p.casts_allowed, p.casts_used, p.casts_left, p.orbs_left, p.familiars_left, p.continues, p.powerups, p.seconds
FROM plays p JOIN racers r ON r.id = p.racer_id;

-- One row per campaign level: how hard it plays. first_try_win_pct counts
-- only attempts at levels the player hadn't beaten yet.
CREATE OR REPLACE VIEW level_summary AS
SELECT level, MAX(casts_allowed) AS casts_allowed, COUNT(*) AS attempts, COUNT(DISTINCT racer_id) AS players,
  SUM(ended = 'won') AS wins, ROUND(100 * AVG(ended = 'won')) AS win_pct,
  ROUND(100 * AVG(CASE WHEN replay = 0 THEN ended = 'won' END)) AS first_try_win_pct,
  SUM(ended = 'quit') AS quits,
  ROUND(AVG(CASE WHEN ended = 'won' THEN casts_used END), 1) AS casts_to_win,
  ROUND(AVG(CASE WHEN ended = 'won' THEN casts_left END), 1) AS casts_left_on_win,
  ROUND(AVG(CASE WHEN ended = 'won' THEN stars END), 2) AS stars_on_win,
  ROUND(AVG(CASE WHEN ended <> 'won' THEN orbs_left END), 1) AS orbs_left_on_loss,
  ROUND(AVG(continues), 2) AS continues, ROUND(AVG(seconds)) AS seconds, MAX(played_at) AS last_played
FROM plays WHERE mode = 'campaign' GROUP BY level;

-- Star Forge, by difficulty and kind of level.
CREATE OR REPLACE VIEW forge_summary AS
SELECT difficulty, layout, objective, COUNT(*) AS attempts, COUNT(DISTINCT racer_id) AS players,
  ROUND(100 * AVG(ended = 'won')) AS win_pct, SUM(ended = 'quit') AS quits,
  ROUND(AVG(casts_allowed), 1) AS casts_allowed,
  ROUND(AVG(CASE WHEN ended = 'won' THEN casts_used END), 1) AS casts_to_win,
  ROUND(AVG(CASE WHEN ended = 'won' THEN casts_left END), 1) AS casts_left_on_win,
  ROUND(AVG(CASE WHEN ended <> 'won' THEN orbs_left END), 1) AS orbs_left_on_loss,
  ROUND(AVG(continues), 2) AS continues, ROUND(AVG(seconds)) AS seconds
FROM plays WHERE mode = 'forge' GROUP BY difficulty, layout, objective;
