-- Paid placement in the home page slideshow (Phase 5).
-- An advert is featured while featured_until is in the future and the advert
-- itself is live. Payment is arranged offline; staff set the end date.
ALTER TABLE listings ADD COLUMN featured_at INTEGER;
ALTER TABLE listings ADD COLUMN featured_until INTEGER;
CREATE INDEX idx_listings_featured ON listings (featured_until) WHERE featured_until IS NOT NULL;
