-- Single-use codes. Only a SHA-256 hash of each code is stored, never the code itself.
CREATE TABLE IF NOT EXISTS access_codes (
  code_hash TEXT PRIMARY KEY,
  package TEXT NOT NULL,
  games INTEGER,
  created_at INTEGER NOT NULL,
  redeemed_by TEXT,
  redeemed_at INTEGER
);
CREATE INDEX IF NOT EXISTS access_codes_by_package ON access_codes(package, redeemed_at);

-- What a signed-in account has unlocked, one row per redeemed code.
CREATE TABLE IF NOT EXISTS user_entitlements (
  user_id TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  package TEXT NOT NULL,
  games INTEGER,
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, code_hash)
);
CREATE INDEX IF NOT EXISTS user_entitlements_by_user ON user_entitlements(user_id);
