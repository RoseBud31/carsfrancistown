-- A middle photo size (960px on the long edge) made in the browser at upload
-- time, alongside the 1600px photo and the 480px thumbnail. Phones download
-- this one instead of the full photo, about a third of the bytes.
-- NULL for photos uploaded before it existed: the site then uses the other two
-- (scripts/backfill-medium.ts adds it to those).
ALTER TABLE uploads ADD COLUMN key_medium TEXT;
ALTER TABLE listing_photos ADD COLUMN key_medium TEXT;
