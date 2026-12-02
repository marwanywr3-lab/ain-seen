-- The emoji category was withdrawn; its rows leave the database so the bank matches the published file.
DELETE FROM question_reports WHERE question_id IN (SELECT id FROM questions WHERE category_id='c94');
DELETE FROM questions WHERE category_id='c94';
