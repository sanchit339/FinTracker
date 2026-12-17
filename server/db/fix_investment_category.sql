-- Fix "Invested" always showing ₹0.
--
-- The app (email parser, dashboard and analytics queries) uses the category
-- name 'Investment', but older copies of schema.sql seeded 'Investments'.
-- The parser's category lookup then found nothing, so investment debits were
-- saved with no category and counted as ordinary spending.
--
-- Safe to run more than once. Run it in the Neon SQL Editor (or psql).

BEGIN;

-- 1) Rename the seeded system category, unless 'Investment' already exists.
UPDATE categories
SET name = 'Investment'
WHERE name = 'Investments'
  AND user_id IS NULL
  AND NOT EXISTS (
      SELECT 1 FROM categories WHERE name = 'Investment' AND user_id IS NULL
  );

-- 2) Make sure the system category exists even if neither name was seeded.
INSERT INTO categories (user_id, name, color, icon, is_system)
SELECT NULL, 'Investment', '#6366F1', '📈', TRUE
WHERE NOT EXISTS (
    SELECT 1 FROM categories WHERE name = 'Investment' AND user_id IS NULL
);

-- 3) Re-categorise past debits the parser meant to file as Investment but
--    could not. Mirrors emailParser.categorizeTransaction: only rows left with
--    no category, and not the ₹13 transport override that runs first.
UPDATE transactions t
SET category_id = (
    SELECT id FROM categories WHERE name = 'Investment' AND user_id IS NULL ORDER BY id LIMIT 1
)
WHERE t.category_id IS NULL
  AND t.type = 'DEBIT'
  AND t.amount <> 13
  AND (
      t.description ILIKE '%groww%'
      OR t.description ILIKE '%zerodha%'
      OR t.description ILIKE '%mutual fund%'
      OR t.description ILIKE '%investment%'
      OR t.description ILIKE '%stock%'
      OR t.description ILIKE '%sip%'
  );

COMMIT;

-- 4) Check: investment debits per month.
SELECT date_trunc('month', t.transaction_date) AS month, COUNT(*), SUM(t.amount)
FROM transactions t
JOIN categories c ON c.id = t.category_id
WHERE c.name = 'Investment' AND t.type = 'DEBIT'
GROUP BY 1
ORDER BY 1 DESC;
