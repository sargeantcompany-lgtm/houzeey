-- Lawlab Conveyancing covers QLD, NSW, VIC and NT (Aslam, 21 December 2026). Show it to owners.
UPDATE solicitor_directory
SET states = ARRAY['NSW', 'NT', 'QLD', 'VIC']::text[], hidden = FALSE,
    admin_note = 'Covers QLD, NSW, VIC and NT (confirmed by Aslam 21 Dec 2026).', updated_at = NOW()
WHERE firm ILIKE 'Lawlab%' AND contact_name IS NOT NULL AND email IS NOT NULL;
