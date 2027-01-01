-- The match an account left unfinished: one played with others and one played alone. Only matches paid for are kept.
CREATE TABLE IF NOT EXISTS saved_matches (
  user_id TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('group','solo')),
  id TEXT NOT NULL UNIQUE,
  -- room, offline, guess, mime, cup or solo.
  kind TEXT NOT NULL,
  -- JSON: the names and scores shown on its card.
  info TEXT NOT NULL DEFAULT '{}',
  -- JSON: the whole match. Empty for a room, which keeps its own.
  payload TEXT NOT NULL DEFAULT '',
  room_code TEXT,
  started_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, slot)
);
