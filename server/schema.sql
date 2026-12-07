-- Infinite Bubble: the Star Race database (MySQL 5.7+ or MariaDB 10.3+).
-- Import this once into an empty database, e.g. in cPanel → phpMyAdmin →
-- (your database) → Import. It only creates tables; it never drops any.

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
