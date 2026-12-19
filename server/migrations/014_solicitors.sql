-- Phase 2: solicitors are optional when listing, and there is a list Houzeey manages.

-- Firms Houzeey lists for owners to choose from. Admins add, edit and hide them.
CREATE TABLE IF NOT EXISTS solicitor_directory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firm VARCHAR(255) NOT NULL,
  contact_name VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  email VARCHAR(255) NOT NULL,
  states TEXT[] NOT NULL DEFAULT '{}',
  suburbs TEXT NOT NULL DEFAULT '',
  hidden BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- The owner's solicitor or conveyancer for a listing (one per listing, added now or later).
CREATE TABLE IF NOT EXISTS listing_solicitors (
  listing_id UUID PRIMARY KEY REFERENCES listings(id) ON DELETE CASCADE,
  directory_id UUID REFERENCES solicitor_directory(id) ON DELETE SET NULL,
  name VARCHAR(255) NOT NULL,
  firm VARCHAR(255),
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  licence VARCHAR(100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Keep the solicitor each existing listing already named.
INSERT INTO listing_solicitors (listing_id, name, firm, email, phone, licence)
SELECT DISTINCT ON (listing_id) listing_id, solicitor_name, solicitor_firm, solicitor_email, solicitor_phone, registration_number
FROM solicitor_reviews
ORDER BY listing_id, created_at DESC
ON CONFLICT (listing_id) DO NOTHING;

-- Review links still waiting are no longer needed.
UPDATE solicitor_reviews SET status = 'superseded' WHERE status = 'pending';

-- Listings that were only waiting on a solicitor go live (the owner's ID is verified).
UPDATE listings l SET status = 'active', updated_at = NOW()
FROM users u
WHERE u.id = l.user_id AND l.type = 'sale' AND l.status = 'pending_review' AND u.verified = TRUE;
