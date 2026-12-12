-- Record of each signed-in user's consent to the privacy policy and terms: who, when, which version.
CREATE TABLE IF NOT EXISTS account_consents (
  user_id TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  accepted_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, policy_version)
);
