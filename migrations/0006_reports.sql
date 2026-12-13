-- Reports (brief 8.6): what happened to adverts each month, and how often
-- each advert is viewed.

-- One row per advert event. No foreign keys: rows outlive purged adverts and
-- deleted dealers, so past months still add up.
CREATE TABLE listing_events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  listing_id   INTEGER NOT NULL,
  stock_number TEXT NOT NULL,
  dealer_id    INTEGER NOT NULL,
  type         TEXT NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('posted', 'renewed', 'expired', 'binned')),
  at           INTEGER NOT NULL
);
CREATE INDEX idx_listing_events_at ON listing_events (at);
CREATE INDEX idx_listing_events_dealer ON listing_events (dealer_id, at);

-- Adverts that already exist: their first posting, latest renewal and expiry.
INSERT INTO listing_events (listing_id, stock_number, dealer_id, type, kind, at)
  SELECT id, stock_number, dealer_id, type, 'posted', published_at FROM listings;
INSERT INTO listing_events (listing_id, stock_number, dealer_id, type, kind, at)
  SELECT id, stock_number, dealer_id, type, 'renewed', renewed_at FROM listings WHERE renewed_at IS NOT NULL AND renewed_at > published_at;
INSERT INTO listing_events (listing_id, stock_number, dealer_id, type, kind, at)
  SELECT id, stock_number, dealer_id, type, CASE WHEN expired_at >= expires_at THEN 'expired' ELSE 'binned' END, expired_at
    FROM listings WHERE status = 'expired' AND expired_at IS NOT NULL;

-- From now on the database records them itself, whichever screen or job
-- changes the advert.
CREATE TRIGGER trg_listing_posted AFTER INSERT ON listings
BEGIN
  INSERT INTO listing_events (listing_id, stock_number, dealer_id, type, kind, at)
  VALUES (NEW.id, NEW.stock_number, NEW.dealer_id, NEW.type, 'posted', NEW.published_at);
END;

CREATE TRIGGER trg_listing_renewed AFTER UPDATE OF renewed_at ON listings
WHEN NEW.renewed_at IS NOT NULL AND NEW.renewed_at IS NOT OLD.renewed_at
BEGIN
  INSERT INTO listing_events (listing_id, stock_number, dealer_id, type, kind, at)
  VALUES (NEW.id, NEW.stock_number, NEW.dealer_id, NEW.type, 'renewed', NEW.renewed_at);
END;

-- Reaching the end date (the nightly job sets expired_at = expires_at) is
-- "expired"; Move to bin before then is "binned".
CREATE TRIGGER trg_listing_expired AFTER UPDATE OF status ON listings
WHEN OLD.status = 'active' AND NEW.status = 'expired'
BEGIN
  INSERT INTO listing_events (listing_id, stock_number, dealer_id, type, kind, at)
  VALUES (NEW.id, NEW.stock_number, NEW.dealer_id, NEW.type,
          CASE WHEN NEW.expired_at >= OLD.expires_at THEN 'expired' ELSE 'binned' END,
          COALESCE(NEW.expired_at, NEW.updated_at));
END;

-- Advert page views per month (Botswana time), counted once per visit by the
-- public site. listings.views keeps the all-time total.
CREATE TABLE listing_views (
  listing_id INTEGER NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  month      TEXT NOT NULL,                           -- YYYY-MM
  views      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (listing_id, month)
) WITHOUT ROWID;
CREATE INDEX idx_listing_views_month ON listing_views (month, views);
