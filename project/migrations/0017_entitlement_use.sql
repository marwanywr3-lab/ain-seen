-- How many games of each code this account has already used (a room uses one game).
ALTER TABLE user_entitlements ADD COLUMN used INTEGER NOT NULL DEFAULT 0;
