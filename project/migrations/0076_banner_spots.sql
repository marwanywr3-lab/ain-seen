-- Where Bulbul's logo sits on each picture of a banner and how large it is, as the admin placed it. Empty: the usual corner.
ALTER TABLE banners ADD COLUMN spots TEXT NOT NULL DEFAULT '';
