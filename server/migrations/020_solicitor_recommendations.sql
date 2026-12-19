-- The solicitor list is recommendations only. Firms can have a website, a private admin note
-- and a referral-fee flag. A firm can sit hidden with no contact yet (it can't be shown until it has one).
ALTER TABLE solicitor_directory ALTER COLUMN contact_name DROP NOT NULL;
ALTER TABLE solicitor_directory ALTER COLUMN email DROP NOT NULL;
ALTER TABLE solicitor_directory ADD COLUMN IF NOT EXISTS website VARCHAR(500);
ALTER TABLE solicitor_directory ADD COLUMN IF NOT EXISTS admin_note TEXT NOT NULL DEFAULT '';
ALTER TABLE solicitor_directory ADD COLUMN IF NOT EXISTS referral_fee BOOLEAN NOT NULL DEFAULT FALSE;

-- When the owner confirmed "You're choosing [firm]. They're an independent firm, not part of Houzeey."
ALTER TABLE listing_solicitors ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;

-- Seed entries (Adam's brief). Only added once, by firm name.
INSERT INTO solicitor_directory (firm, contact_name, phone, email, states, suburbs, website, admin_note, hidden)
SELECT 'Settle Easy (Legal Easy Pty Ltd)', 'Maddy McCarthy, Practice Manager QLD', '1800 886 688',
  'maddy.mccarthy@settleeasy.com.au', ARRAY['QLD'], '', 'https://www.settleeasy.com.au',
  'National firm. Confirmed by email 27 Nov 2026 they handle private (owner) sales: Form 2 Seller Disclosure, contract of sale, deposit in trust, PEXA settlement.',
  FALSE
WHERE NOT EXISTS (SELECT 1 FROM solicitor_directory WHERE firm ILIKE 'Settle Easy%');

INSERT INTO solicitor_directory (firm, contact_name, phone, email, states, suburbs, website, admin_note, hidden)
SELECT 'Home-in (CommBank)', NULL, NULL, NULL, ARRAY[]::text[], '', NULL,
  'Hidden until Adam has a contact and they confirm they handle owner sales. Add the contact, email, website and states, then Show.',
  TRUE
WHERE NOT EXISTS (SELECT 1 FROM solicitor_directory WHERE firm ILIKE 'Home-in%');
