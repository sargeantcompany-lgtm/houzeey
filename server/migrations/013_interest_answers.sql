-- Buyers answer the owner's own questions when they register interest (moved from the
-- inspection request). Stored with the question text: [{ "q": "...", "a": "..." }]. Additive only.
ALTER TABLE listing_interest ADD COLUMN IF NOT EXISTS answers JSONB NOT NULL DEFAULT '[]';
