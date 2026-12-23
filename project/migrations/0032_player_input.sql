-- What a player writes when reporting a question. Still nothing about who sent it.
ALTER TABLE content_reports ADD COLUMN details TEXT NOT NULL DEFAULT '';
-- Whether the suggester's name may be shown. Earlier suggestions were sent under the promise that it would not be.
ALTER TABLE questions ADD COLUMN show_name INTEGER NOT NULL DEFAULT 0;
-- Ideas for whole categories.
CREATE TABLE IF NOT EXISTS category_suggestions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  example TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS category_suggestions_open ON category_suggestions(status,created_at);
-- The one question that shows what a category is like, the same for everybody.
CREATE TABLE IF NOT EXISTS category_trials (
  category_id TEXT PRIMARY KEY,
  question_id INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
