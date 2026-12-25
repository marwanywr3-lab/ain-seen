-- Who may enter the admin panel, and as what. The person is known by their Bulbul account.
CREATE TABLE IF NOT EXISTS admin_roles (
  user_id TEXT PRIMARY KEY,
  role TEXT NOT NULL CHECK(role IN ('admin','auditor','reviewer')),
  name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS admin_roles_one_admin ON admin_roles(role) WHERE role='admin';
CREATE TABLE IF NOT EXISTS admin_requests (
  user_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
-- The hash of a random code that makes one account the admin. It works once and is deleted with its use.
INSERT OR REPLACE INTO question_settings(key,value,updated_at) VALUES('admin_setup_hash','0ae945b98b99e250cc6339665dc92fca2e84baa0f8e335913127e2d9d2d33d1c',0);
-- Every session of the old sign-in ends here.
DELETE FROM question_admin_sessions;

-- What reviewers suggest. Nothing of it reaches the game before an admin or an auditor publishes it.
CREATE TABLE IF NOT EXISTS review_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sent','done')),
  created_at INTEGER NOT NULL,
  sent_at INTEGER,
  done_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS review_reports_one_draft ON review_reports(user_id) WHERE status='draft';
CREATE INDEX IF NOT EXISTS review_reports_by_status ON review_reports(status,sent_at);
CREATE TABLE IF NOT EXISTS review_edits (
  report_id INTEGER NOT NULL,
  question_id INTEGER NOT NULL,
  category_id TEXT NOT NULL,
  before TEXT NOT NULL CHECK(json_valid(before)),
  draft TEXT NOT NULL CHECK(json_valid(draft)),
  status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting','accepted','refused','published')),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(report_id,question_id)
);

-- The packages the Android app sells. The id is the product's id in Play Console, where its price is set.
CREATE TABLE IF NOT EXISTS play_products (
  id TEXT PRIMARY KEY,
  games INTEGER NOT NULL CHECK(games BETWEEN 1 AND 1000),
  active INTEGER NOT NULL DEFAULT 1,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
INSERT OR IGNORE INTO play_products(id,games,active,position,created_at) VALUES('games_3',3,1,1,0),('games_10',10,1,2,0);

-- Refunds. `owed` is what was played from refunded purchases and is taken from the next one.
CREATE TABLE IF NOT EXISTS play_accounts (
  user_id TEXT PRIMARY KEY,
  owed INTEGER NOT NULL DEFAULT 0 CHECK(owed>=0),
  refunds INTEGER NOT NULL DEFAULT 0,
  blocked INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
-- The games of this purchase that paid an older debt, and whether that was settled.
ALTER TABLE play_purchases ADD COLUMN debt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE play_purchases ADD COLUMN settled INTEGER NOT NULL DEFAULT 1;
-- 0 not refunded, 1 being recorded, 2 recorded.
ALTER TABLE play_purchases ADD COLUMN refund_state INTEGER NOT NULL DEFAULT 0;
ALTER TABLE play_purchases ADD COLUMN refunded_at INTEGER;
ALTER TABLE play_purchases ADD COLUMN refund_used INTEGER;
