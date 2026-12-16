-- Engines & parts categories, the dashboard visitor counter, and the AI chat
-- key the Owner adds in the dashboard.

-- Parts categories live beside service categories in one table, and parts
-- adverts use listings.service_category_id like services do. kind keeps the
-- two lists apart in the form, the filters and Site settings → Lists.
ALTER TABLE service_categories ADD COLUMN kind TEXT NOT NULL DEFAULT 'service' CHECK (kind IN ('service', 'parts'));
CREATE INDEX idx_service_categories_kind ON service_categories (kind, sort_order);

INSERT INTO service_categories (slug, name, sort_order, kind) VALUES
  ('engines', 'Engines', 10, 'parts'),
  ('spare-parts', 'Spare parts', 20, 'parts');

-- Parts adverts already on the site: engines by their title, the rest spare parts.
UPDATE listings
   SET service_category_id = (SELECT id FROM service_categories WHERE slug = 'engines')
 WHERE type = 'parts_offer' AND service_category_id IS NULL AND lower(title) LIKE '%engine%';
UPDATE listings
   SET service_category_id = (SELECT id FROM service_categories WHERE slug = 'spare-parts')
 WHERE type = 'parts_offer' AND service_category_id IS NULL;

-- Visitors per Botswana day (YYYY-MM-DD). A browser is counted once a day;
-- nothing about the visitor is stored.
CREATE TABLE site_visits (
  day      TEXT PRIMARY KEY,
  visitors INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;

-- Secrets the Owner sets in the dashboard (the AI chat key). The value is
-- encrypted with the Worker secret DATA_KEY and never sent back to a browser;
-- only its last four characters are shown.
CREATE TABLE app_secrets (
  name       TEXT PRIMARY KEY,
  value      TEXT NOT NULL,                               -- base64 iv + AES-GCM ciphertext
  last4      TEXT NOT NULL,
  meta       TEXT NOT NULL DEFAULT '{}',                  -- JSON, not secret: provider and model
  updated_at INTEGER NOT NULL,
  updated_by INTEGER REFERENCES users (id) ON DELETE SET NULL
) WITHOUT ROWID;
