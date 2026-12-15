-- The "+" in hello+qatest@houzeey.com was stripped at sign-up, so the QA test account took
-- the real hello@houzeey.com address. Give it its own address and free up the real one.
UPDATE users SET email = 'qa-test@houzeey.com'
WHERE id = '53c7358e-e31f-4c89-a8f3-da997d4b7458'
  AND email = 'hello@houzeey.com'
  AND NOT EXISTS (SELECT 1 FROM users WHERE email = 'qa-test@houzeey.com');
