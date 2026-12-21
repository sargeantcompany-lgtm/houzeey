-- Runs 024 again: the live review login was (re)created after 024 had already run on 21 Dec 2026.
UPDATE users SET verified = TRUE, name = 'Apple Review'
WHERE email = 'appreview@houzeey.com' AND role IN ('buyer', 'seller');

INSERT INTO listings
  (user_id, type, property_type, title, address, suburb, state, postcode, beds, baths, cars,
   description, price, price_display, features, show_address, status, review_only)
SELECT u.id, 'sale', 'house', 'TEST HOME - Apple App Review only (not a real property)',
  '1 Test Street', 'Brisbane City', 'QLD', '4000', 3, 2, 1,
  'TEST HOME FOR APPLE APP REVIEW. This is not a real property and is not for sale. Only the Apple Review login can see it, and it can never be published to buyers. Use it to see how an owner''s listing, its details and the listing tools look in the app.',
  750000, 'exact', ARRAY['Air conditioning', 'Garden'], FALSE, 'draft', TRUE
FROM users u
WHERE u.email = 'appreview@houzeey.com' AND u.role IN ('buyer', 'seller')
  AND NOT EXISTS (SELECT 1 FROM listings l WHERE l.user_id = u.id AND l.review_only);
