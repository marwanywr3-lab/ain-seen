-- A question holds 50, 100 or 150 points instead of 200, 400 or 600. The column allowed the old ones only, so the table is built again;
-- every row moves as it is, the admin's edits with it, and only its points change.
-- Reports point at questions, which would stop the old table from being dropped: they wait aside and come back as they were.
CREATE TABLE question_reports_points_2027 AS SELECT * FROM question_reports;
DELETE FROM question_reports;
CREATE TABLE questions_points_2027 (
  id INTEGER PRIMARY KEY,
  category_id TEXT NOT NULL,
  category TEXT NOT NULL,
  points INTEGER NOT NULL CHECK(points IN (50,100,150)),
  payload TEXT NOT NULL CHECK(json_valid(payload)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('legacy','pending','approved','rejected')),
  source TEXT NOT NULL DEFAULT 'bank' CHECK(source IN ('bank','player','admin')),
  ai_check TEXT CHECK(ai_check IS NULL OR json_valid(ai_check)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  submitter_name TEXT,
  submitter_email TEXT,
  notification_status TEXT NOT NULL DEFAULT 'not_configured',
  show_name INTEGER NOT NULL DEFAULT 0,
  flagged INTEGER NOT NULL DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0
);
INSERT INTO questions_points_2027(id,category_id,category,points,payload,status,source,ai_check,created_at,updated_at,submitter_name,submitter_email,notification_status,show_name,flagged,verified)
SELECT id,category_id,category,points/4,json_set(payload,'$.points',points/4),status,source,ai_check,created_at,updated_at,submitter_name,submitter_email,notification_status,show_name,flagged,verified FROM questions;
DROP TABLE questions;
ALTER TABLE questions_points_2027 RENAME TO questions;
CREATE INDEX questions_public ON questions(status,category_id,points);
INSERT INTO question_reports SELECT * FROM question_reports_points_2027;
DROP TABLE question_reports_points_2027;
UPDATE review_edits SET before=json_set(before,'$.points',json_extract(before,'$.points')/4) WHERE json_extract(before,'$.points') IN (200,400,600);
UPDATE review_edits SET draft=json_set(draft,'$.points',json_extract(draft,'$.points')/4) WHERE json_extract(draft,'$.points') IN (200,400,600);
