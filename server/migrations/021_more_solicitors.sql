-- More solicitor list updates from Aslam, 21 December 2026.
-- Personal contact details (mobiles, extra staff) are added by an admin in Admin > Solicitors, not here.

-- Settle Easy also covers NSW and VIC.
UPDATE solicitor_directory
SET states = ARRAY(SELECT DISTINCT unnest(states || ARRAY['NSW', 'VIC']::text[]) ORDER BY 1), updated_at = NOW()
WHERE firm ILIKE 'Settle Easy%' AND NOT (states @> ARRAY['NSW', 'VIC']::text[]);

-- Lawlab Conveyancing: hidden until Adam confirms which states they cover and that they handle owner (private) sales.
INSERT INTO solicitor_directory (firm, contact_name, phone, email, states, suburbs, website, admin_note, hidden)
SELECT 'Lawlab Conveyancing', 'Conveyancing team', '1800 529 522',
  'conveyancing@lawlab.com.au', ARRAY[]::text[], '', 'https://www.lawlab.com.au',
  'Hidden until Adam confirms the states they cover and that they handle private (owner) sales. Tick the states in Edit, then Show.',
  TRUE
WHERE NOT EXISTS (SELECT 1 FROM solicitor_directory WHERE firm ILIKE 'Lawlab%');

-- Not using Home-in (CommBank). It was never shown to owners, so no listing chose it.
DELETE FROM solicitor_directory d
WHERE d.firm ILIKE 'Home-in%' AND NOT EXISTS (SELECT 1 FROM listing_solicitors ls WHERE ls.directory_id = d.id);
