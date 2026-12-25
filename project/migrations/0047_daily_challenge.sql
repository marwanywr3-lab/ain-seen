-- «تحدي اليوم»: the two categories of each day with their questions, and one run per account per day.
CREATE TABLE IF NOT EXISTS daily_challenges (
  day TEXT PRIMARY KEY,
  category_ids TEXT NOT NULL,
  questions TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  -- When the prizes of the day were given; empty while the day is open.
  settled_at INTEGER
);
CREATE TABLE IF NOT EXISTS daily_runs (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL,
  -- The name the player chose for the leaderboard; nothing else of the account is shown.
  name TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  -- JSON: the chosen option of each answered cell.
  answers TEXT NOT NULL DEFAULT '{}',
  finished_at INTEGER,
  -- The time of the run with the penalties, in milliseconds; it alone decides the order.
  total_ms INTEGER,
  PRIMARY KEY (day, user_id)
);
-- The games won, one winner for each place of a day.
CREATE TABLE IF NOT EXISTS daily_prizes (
  day TEXT NOT NULL,
  place INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  total_ms INTEGER NOT NULL,
  games INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0,
  revoked INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, place)
);
CREATE INDEX IF NOT EXISTS daily_prizes_by_user ON daily_prizes(user_id, day);
CREATE INDEX IF NOT EXISTS daily_runs_board ON daily_runs(day, total_ms, finished_at);
