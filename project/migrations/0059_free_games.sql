-- Free games: one for every account, and those the admin schedules for an occasion.
CREATE TABLE IF NOT EXISTS gifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  occasion TEXT NOT NULL,
  games INTEGER NOT NULL,
  starts_at INTEGER NOT NULL,
  -- The moment after the last day: the games of the occasion stop then.
  ends_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS gifts_by_time ON gifts(ends_at, starts_at);
-- When the games stop being playable; empty for games that never end.
ALTER TABLE user_entitlements ADD COLUMN expires_at INTEGER;
