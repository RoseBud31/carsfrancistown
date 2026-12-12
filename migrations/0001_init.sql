-- carsfrancistown.com initial schema
-- All timestamps are INTEGER milliseconds since the Unix epoch (UTC).
-- Money is INTEGER Botswana Pula (no thebe).


-- ---------------------------------------------------------------------------
-- App metadata: cache versions and counters
-- ---------------------------------------------------------------------------
CREATE TABLE app_meta (
  key   TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
INSERT INTO app_meta (key, value) VALUES
  ('settings_version', 1),
  ('data_version', 1),
  ('stock_counter', 0);

-- ---------------------------------------------------------------------------
-- Users (dashboard roles). Identity comes from Cloudflare Access.
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL DEFAULT '',
  role          TEXT NOT NULL CHECK (role IN ('owner', 'staff')),
  is_active     INTEGER NOT NULL DEFAULT 1,
  created_at    INTEGER NOT NULL,
  last_login_at INTEGER
);

-- ---------------------------------------------------------------------------
-- Dealers (advertisers)
-- ---------------------------------------------------------------------------
CREATE TABLE dealers (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  slug             TEXT NOT NULL UNIQUE,
  name             TEXT NOT NULL,
  type             TEXT NOT NULL CHECK (type IN ('car_dealer', 'rental_company', 'service_provider', 'parts_seller')),
  logo_key         TEXT,
  phone_1          TEXT NOT NULL,
  phone_1_whatsapp INTEGER NOT NULL DEFAULT 1,
  phone_1_call     INTEGER NOT NULL DEFAULT 1,
  phone_2          TEXT,
  phone_2_whatsapp INTEGER NOT NULL DEFAULT 0,
  phone_2_call     INTEGER NOT NULL DEFAULT 0,
  location         TEXT,
  address          TEXT,
  about            TEXT,
  is_active        INTEGER NOT NULL DEFAULT 1,
  internal_notes   TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX idx_dealers_active_type ON dealers (is_active, type, name);

-- ---------------------------------------------------------------------------
-- Managed lists
-- ---------------------------------------------------------------------------
CREATE TABLE brands (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_hidden  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE models (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  brand_id   INTEGER NOT NULL REFERENCES brands (id) ON DELETE CASCADE,
  slug       TEXT NOT NULL,
  name       TEXT NOT NULL COLLATE NOCASE,
  is_hidden  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (brand_id, slug),
  UNIQUE (brand_id, name)
);

CREATE TABLE body_types (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_hidden  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE service_categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_hidden  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE feature_groups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_hidden  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE features (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  key        TEXT NOT NULL UNIQUE,
  group_id   INTEGER NOT NULL REFERENCES feature_groups (id),
  name       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  -- Hidden features stay on old adverts but are removed from the form.
  is_hidden  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_features_group ON features (group_id, sort_order);

-- ---------------------------------------------------------------------------
-- Listings (adverts)
-- ---------------------------------------------------------------------------
CREATE TABLE listings (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  stock_number        TEXT NOT NULL UNIQUE,           -- CF-00001
  type                TEXT NOT NULL CHECK (type IN ('vehicle_sale', 'rental', 'service', 'parts_offer')),
  dealer_id           INTEGER NOT NULL REFERENCES dealers (id),
  title               TEXT NOT NULL,

  -- Vehicle: required tier
  brand_id            INTEGER REFERENCES brands (id),
  model_id            INTEGER REFERENCES models (id),
  price               INTEGER,                        -- BWP; required for vehicle_sale
  -- Vehicle: key details
  variant             TEXT,
  body_type_id        INTEGER REFERENCES body_types (id),
  year                INTEGER,
  mileage_km          INTEGER,
  transmission        TEXT CHECK (transmission IN ('manual', 'automatic')),
  fuel                TEXT CHECK (fuel IN ('petrol', 'diesel', 'hybrid', 'electric', 'lpg')),
  -- Vehicle: more details
  engine_cc           INTEGER,
  drive               TEXT CHECK (drive IN ('2wd', '4x4', 'awd')),
  driving_side        TEXT CHECK (driving_side IN ('rhd', 'lhd')),
  colour              TEXT,
  condition           TEXT CHECK (condition IN ('used', 'new', 'damaged')),
  previous_owners     INTEGER,
  service_history     TEXT CHECK (service_history IN ('full', 'partial', 'none')),
  extra_notes         TEXT,

  -- Rental
  price_per_day       INTEGER,

  -- Service
  service_category_id INTEGER REFERENCES service_categories (id),
  available_24_7      INTEGER NOT NULL DEFAULT 0,
  area_served         TEXT,

  -- Common
  description         TEXT,
  contact_override    TEXT,                           -- JSON: same phone shape as dealers, or NULL

  -- Lifecycle
  status              TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'deleted')),
  published_at        INTEGER NOT NULL,
  renewed_at          INTEGER,
  last_listed_at      INTEGER NOT NULL,               -- max(published_at, renewed_at); used for "Newest"
  expires_at          INTEGER NOT NULL,
  expired_at          INTEGER,
  purge_at            INTEGER,

  views               INTEGER NOT NULL DEFAULT 0,
  created_by          INTEGER REFERENCES users (id) ON DELETE SET NULL,
  updated_by          INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at          INTEGER NOT NULL,
  updated_at          INTEGER NOT NULL
);
CREATE INDEX idx_listings_status_type_expires ON listings (status, type, expires_at);
CREATE INDEX idx_listings_status_type_listed  ON listings (status, type, last_listed_at);
CREATE INDEX idx_listings_status_type_price   ON listings (status, type, price);
CREATE INDEX idx_listings_dealer_status       ON listings (dealer_id, status);
CREATE INDEX idx_listings_brand_model         ON listings (brand_id, model_id);
CREATE INDEX idx_listings_purge               ON listings (purge_at);
CREATE INDEX idx_listings_service_cat         ON listings (service_category_id, status);
-- stock_number already has a UNIQUE index.

CREATE TABLE listing_photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id INTEGER NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  key_full   TEXT NOT NULL,
  key_thumb  TEXT NOT NULL,
  width      INTEGER NOT NULL,
  height     INTEGER NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_listing_photos_listing ON listing_photos (listing_id, sort_order);

-- Join table so the public site can filter by feature (e.g. Diff lock).
CREATE TABLE listing_features (
  listing_id INTEGER NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  feature_id INTEGER NOT NULL REFERENCES features (id) ON DELETE CASCADE,
  PRIMARY KEY (listing_id, feature_id)
) WITHOUT ROWID;
CREATE INDEX idx_listing_features_feature ON listing_features (feature_id, listing_id);

-- ---------------------------------------------------------------------------
-- Audit log (kept 180 days by the cron job)
-- ---------------------------------------------------------------------------
CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users (id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  entity     TEXT NOT NULL,
  entity_id  TEXT,
  summary    TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_created ON audit_log (created_at);
CREATE INDEX idx_audit_user    ON audit_log (user_id, created_at);

-- ---------------------------------------------------------------------------
-- Site settings (CMS). One JSON document per section key.
-- ---------------------------------------------------------------------------
CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,                           -- JSON
  updated_at INTEGER NOT NULL,
  updated_by INTEGER REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE pages (
  slug             TEXT PRIMARY KEY,
  title            TEXT NOT NULL,
  body             TEXT NOT NULL DEFAULT '',          -- Markdown
  meta_title       TEXT,
  meta_description TEXT,
  is_published     INTEGER NOT NULL DEFAULT 1,
  updated_at       INTEGER NOT NULL,
  updated_by       INTEGER REFERENCES users (id) ON DELETE SET NULL
);

-- ---------------------------------------------------------------------------
-- Chat usage counters (cost control). No transcripts are stored.
-- ---------------------------------------------------------------------------
CREATE TABLE chat_usage (
  day      TEXT PRIMARY KEY,                          -- YYYY-MM-DD (Africa/Gaborone)
  messages INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE rate_limits (
  key          TEXT PRIMARY KEY,                      -- e.g. "chat:1.2.3.4"
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL DEFAULT 0
);
