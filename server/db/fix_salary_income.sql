-- Fix salary transactions that are not counted as income
-- Income in this app = type 'CREDIT' (category alone is not enough)
-- Run these in the Neon SQL Editor.

-- 0) Ensure Salary category exists
SELECT id, name, user_id
FROM categories
WHERE name IN ('Salary', 'Other Income')
ORDER BY name, user_id NULLS FIRST;

-- 1) DIAGNOSE: salary-like rows from end of April onward
SELECT
    t.id,
    t.transaction_date,
    t.type,
    t.amount,
    t.description,
    t.merchant,
    c.name AS category
FROM transactions t
LEFT JOIN categories c ON t.category_id = c.id
WHERE t.transaction_date >= '2026-04-20'
  AND (
        t.description ILIKE '%salary%'
     OR t.description ILIKE '%tata consultancy%'
     OR t.merchant ILIKE '%salary%'
     OR t.merchant ILIKE '%tata consultancy%'
     OR c.name = 'Salary'
  )
ORDER BY t.transaction_date DESC;

-- 2) DIAGNOSE: large CREDIT/DEBIT rows that may be salary but mislabeled
SELECT
    t.id,
    t.transaction_date,
    t.type,
    t.amount,
    t.description,
    t.merchant,
    c.name AS category
FROM transactions t
LEFT JOIN categories c ON t.category_id = c.id
WHERE t.transaction_date >= '2026-04-20'
  AND t.amount >= 20000
ORDER BY t.transaction_date DESC, t.amount DESC;

-- 3) FIX: force salary-like rows to CREDIT + Salary category
-- Preview first (same WHERE as UPDATE)
SELECT t.id, t.type, t.amount, t.description, c.name
FROM transactions t
LEFT JOIN categories c ON t.category_id = c.id
WHERE t.transaction_date >= '2026-04-20'
  AND (
        t.description ILIKE '%salary%'
     OR t.description ILIKE '%tata consultancy%'
     OR t.merchant ILIKE '%salary%'
     OR t.merchant ILIKE '%tata consultancy%'
     OR c.name = 'Salary'
  );

BEGIN;

UPDATE transactions t
SET
    type = 'CREDIT',
    category_id = (
        SELECT id
        FROM categories
        WHERE name = 'Salary'
          AND (user_id IS NULL OR user_id = t.user_id)
        ORDER BY user_id NULLS FIRST
        LIMIT 1
    )
WHERE t.transaction_date >= '2026-04-20'
  AND (
        t.description ILIKE '%salary%'
     OR t.description ILIKE '%tata consultancy%'
     OR t.merchant ILIKE '%salary%'
     OR t.merchant ILIKE '%tata consultancy%'
     OR t.category_id IN (
         SELECT id FROM categories WHERE name = 'Salary'
     )
  );

-- Inspect counts after update
SELECT type, COUNT(*), SUM(amount)
FROM transactions
WHERE transaction_date >= '2026-04-20'
  AND (
        description ILIKE '%salary%'
     OR description ILIKE '%tata consultancy%'
     OR merchant ILIKE '%salary%'
     OR merchant ILIKE '%tata consultancy%'
  )
GROUP BY type;

-- If the preview looks correct:
COMMIT;
-- If not:
-- ROLLBACK;

-- 4) OPTIONAL: if salary credits were never stored (parser failed),
-- re-sync from Settings → full month sync after deploying the parser fix.
-- This SQL only fixes rows already in the transactions table.
