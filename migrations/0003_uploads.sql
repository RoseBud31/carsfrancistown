-- Photos uploaded from the dashboard before their advert is saved.
-- The browser compresses each photo and uploads it as soon as it's picked, so
-- Publish doesn't wait for uploads. Saving the advert moves the files to
-- listings/{id}/ and deletes the row. The daily job removes rows (and their
-- R2 files) left behind by forms that were never saved.
CREATE TABLE uploads (
  id         TEXT PRIMARY KEY,                       -- uuid
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  key_full   TEXT NOT NULL,                          -- uploads/{uuid}-full.webp
  key_thumb  TEXT NOT NULL,
  width      INTEGER NOT NULL,
  height     INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_uploads_user ON uploads (user_id, created_at);
CREATE INDEX idx_uploads_created ON uploads (created_at);
