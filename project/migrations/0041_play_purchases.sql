-- One row per Google Play purchase that was turned into games. The primary key stops a purchase from being used twice.
CREATE TABLE IF NOT EXISTS play_purchases (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  games INTEGER NOT NULL,
  order_id TEXT,
  test INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS play_purchases_by_user ON play_purchases(user_id);
