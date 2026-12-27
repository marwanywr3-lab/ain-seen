-- «معلومة خاطئة» on Islamic questions: the report names its sender and turns the question into a draft (flagged).
-- «مؤكد» (verified) is set by the admin alone, by hand, and never by a migration or an import.
ALTER TABLE questions ADD COLUMN flagged INTEGER NOT NULL DEFAULT 0;
ALTER TABLE questions ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE content_reports ADD COLUMN islamic INTEGER NOT NULL DEFAULT 0;
ALTER TABLE content_reports ADD COLUMN reporter_name TEXT NOT NULL DEFAULT '';
ALTER TABLE content_reports ADD COLUMN reporter_email TEXT NOT NULL DEFAULT '';
ALTER TABLE content_reports ADD COLUMN user_id TEXT;
CREATE INDEX IF NOT EXISTS content_reports_user ON content_reports(user_id);
