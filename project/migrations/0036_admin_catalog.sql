-- Categories and lists the admin adds, and changes to those that come with the game.
CREATE TABLE IF NOT EXISTS catalog_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('category','list')),
  name TEXT NOT NULL,
  image TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  group_id TEXT NOT NULL DEFAULT '',
  sub INTEGER NOT NULL DEFAULT 0,
  parent_id TEXT NOT NULL DEFAULT '',
  members TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(members)),
  state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('active','soon','draft')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
-- Covers and question pictures, already shrunk by the browser.
CREATE TABLE IF NOT EXISTS images (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS content_reports_question ON content_reports(question_id,status);
-- Only the owner's rejection takes a question out of the game, so one sent back for review is simply not reviewed yet.
UPDATE questions SET status='legacy' WHERE status='pending' AND source!='player';
