-- «المسابقات الموسمية»: played alone, set up by an admin, with free games as prizes.
CREATE TABLE IF NOT EXISTS competitions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  -- The moment after the last day.
  ends_at INTEGER NOT NULL,
  -- The banner, like those of the banners table.
  image TEXT NOT NULL,
  wide TEXT NOT NULL DEFAULT '',
  stamp TEXT NOT NULL DEFAULT 'logo',
  spots TEXT NOT NULL DEFAULT '{}',
  -- JSON: ids of categories, and «group:» ids of whole classifications. Empty for everything.
  categories TEXT NOT NULL DEFAULT '[]',
  -- JSON: the levels in order, each with its prize, its condition and its fixed settings.
  levels TEXT NOT NULL,
  entries INTEGER NOT NULL,
  change_level INTEGER NOT NULL DEFAULT 1,
  -- Empty for no limit.
  max_players INTEGER,
  -- Whether the prizes of the best players were given after the end.
  settled INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS competitions_by_time ON competitions(ends_at, starts_at);

CREATE TABLE IF NOT EXISTS competition_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  competition_id INTEGER NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  -- Shown to everyone in the ranking.
  name TEXT NOT NULL,
  level TEXT NOT NULL,
  -- JSON: the questions with their answers, and how far the player got. Neither leaves the server as it is.
  deck TEXT NOT NULL,
  state TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 0,
  -- JSON: ids of the drawn questions, so another try draws others.
  asked TEXT NOT NULL DEFAULT '[]',
  started_at INTEGER NOT NULL,
  finished_at INTEGER,
  score INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0,
  ms INTEGER NOT NULL DEFAULT 0
);
-- One try at a time.
CREATE UNIQUE INDEX IF NOT EXISTS competition_entries_open ON competition_entries(competition_id, user_id) WHERE finished_at IS NULL;
CREATE INDEX IF NOT EXISTS competition_entries_by_user ON competition_entries(user_id, competition_id);
CREATE INDEX IF NOT EXISTS competition_entries_by_rank ON competition_entries(competition_id, level, score);
