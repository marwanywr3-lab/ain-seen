-- The previous bank stays in backup tables that the app never reads.
CREATE TABLE questions_backup_20261209 AS SELECT * FROM questions WHERE source='bank' AND id<300000;
CREATE TABLE question_reports_backup_20261209 AS SELECT * FROM question_reports;
DELETE FROM question_reports WHERE question_id IN (SELECT id FROM questions WHERE source='bank' AND id<300000);
DELETE FROM questions WHERE source='bank' AND id<300000;
