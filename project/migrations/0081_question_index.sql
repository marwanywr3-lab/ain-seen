-- A match reads only its own questions. The device is told which ids there are, picks, and asks for those.
-- One row for each category: the ids of its questions in play by level, and the questions themselves ready to send.
-- A later migration that changes questions ends with the two lines at the end of 0083.
CREATE TABLE IF NOT EXISTS question_packs (
  category_id TEXT PRIMARY KEY,
  stale INTEGER NOT NULL DEFAULT 1,
  ids TEXT NOT NULL DEFAULT '{}',
  payload TEXT NOT NULL DEFAULT '[]'
);
-- The ids of every category together, so a device reads one row.
CREATE TABLE IF NOT EXISTS question_index (
  id INTEGER PRIMARY KEY CHECK (id=1),
  stale INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL DEFAULT '{}',
  -- Questions that stand in two categories under two ids.
  twins TEXT NOT NULL DEFAULT '[]'
);
INSERT OR IGNORE INTO question_packs(category_id) SELECT DISTINCT category_id FROM questions;
INSERT OR IGNORE INTO question_index(id) VALUES (1);
