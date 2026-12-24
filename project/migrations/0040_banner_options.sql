-- Banners now show on the welcome page and on the home page: a second, wide picture for computers, how Bulbul's logo is stamped, and where it shows.
ALTER TABLE banners ADD COLUMN wide TEXT NOT NULL DEFAULT '';
ALTER TABLE banners ADD COLUMN stamp TEXT NOT NULL DEFAULT 'logo';
ALTER TABLE banners ADD COLUMN place TEXT NOT NULL DEFAULT 'both';
