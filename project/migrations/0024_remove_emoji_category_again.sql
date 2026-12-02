-- A deploy that ran with the old file added the emoji category rows back; remove them again.
DELETE FROM question_reports WHERE question_id IN (SELECT id FROM questions WHERE category_id='c94');
DELETE FROM questions WHERE category_id='c94';
