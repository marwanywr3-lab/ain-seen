-- «الأصدقاء»: usernames, friends, groups with their presets, invitations to a room, and points of the solo challenge.
-- Players know each other by username only; the account id never leaves the server.
CREATE TABLE IF NOT EXISTS players (
  user_id TEXT PRIMARY KEY,
  -- Empty after an admin took away an offensive one: the player is asked again.
  username TEXT COLLATE NOCASE UNIQUE,
  named_at INTEGER NOT NULL
);
-- Two rows for each friendship, one from each side.
CREATE TABLE IF NOT EXISTS friends (
  user_id TEXT NOT NULL,
  friend_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, friend_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS friend_requests (
  to_id TEXT NOT NULL,
  from_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (to_id, from_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS friend_requests_sent ON friend_requests(from_id);
CREATE TABLE IF NOT EXISTS friend_blocks (
  user_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, blocked_id)
) WITHOUT ROWID;
-- How many requests and invitations an account sent in a day.
CREATE TABLE IF NOT EXISTS social_limits (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  what TEXT NOT NULL,
  used INTEGER NOT NULL,
  PRIMARY KEY (user_id, day, what)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS name_reports (
  reported_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  username TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (reported_id, reporter_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS friend_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS friend_groups_by_owner ON friend_groups(owner_id);
CREATE TABLE IF NOT EXISTS group_members (
  group_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  -- 0 while the invitation to the group waits for an answer.
  joined INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, user_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS group_members_by_user ON group_members(user_id);
CREATE TABLE IF NOT EXISTS group_presets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  -- JSON: the categories and the settings of a match.
  payload TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS group_presets_by_group ON group_presets(group_id);

-- An invitation to a room lives ten minutes.
CREATE TABLE IF NOT EXISTS play_invites (
  to_id TEXT NOT NULL,
  room_code TEXT NOT NULL,
  from_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (to_id, room_code)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS play_invites_by_time ON play_invites(expires_at);

-- Points of finished solo challenges, for each choice of categories; the empty one is the total.
CREATE TABLE IF NOT EXISTS solo_points (
  user_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  points INTEGER NOT NULL,
  games INTEGER NOT NULL,
  PRIMARY KEY (user_id, category_id)
) WITHOUT ROWID;
-- A challenge counts once, however often its device sends it.
CREATE TABLE IF NOT EXISTS solo_runs (
  user_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, run_id)
) WITHOUT ROWID;
