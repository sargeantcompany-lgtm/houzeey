-- Publishing rules (see server/src/publishRules.js):
--  - Homes are published only in QLD, NSW and VIC. Elsewhere they stay private drafts.
--  - An NSW home needs the owner's "contract of sale is ready" tick before it can go live.
--  - review_only marks the Apple App Review test home, which can never go live.
ALTER TABLE listings ADD COLUMN IF NOT EXISTS contract_ready BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS contract_ready_at TIMESTAMPTZ;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS review_only BOOLEAN NOT NULL DEFAULT FALSE;

-- Live homes the rules no longer allow become private drafts, and the owner is told why.
-- (Homes already under offer are left alone so a deal under way isn't interrupted.)
WITH moved AS (
  UPDATE listings SET status = 'draft', updated_at = NOW()
  WHERE type = 'sale' AND status = 'active'
    AND (state IS NULL OR state NOT IN ('QLD', 'NSW', 'VIC') OR (state = 'NSW' AND NOT contract_ready))
  RETURNING id, user_id, state, address, suburb
)
INSERT INTO notifications (user_id, type, title, body, link)
SELECT user_id, 'listing',
  CASE WHEN state = 'NSW' THEN 'Your NSW listing is now a draft' ELSE 'Your listing is now a draft' END,
  CASE WHEN state = 'NSW'
    THEN 'Selling in NSW? Your contract of sale must be prepared by a solicitor or licensed conveyancer before you can advertise your home. When it''s ready, tick the contract box in Edit listing and put your home back on the market.'
    ELSE 'Houzeey publishes homes in Queensland, New South Wales and Victoria for now. Your listing at ' || COALESCE(address || ', ', '') || COALESCE(suburb, '') || ' is saved as a private draft until we open in your state.'
  END,
  '/my-listings'
FROM moved;
