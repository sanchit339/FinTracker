-- Recategorize NEW GURU SNACKS CENTRE, Sunita Laxman Dhanawade, and Zepto as Food & Dining.
-- Run in the Neon SQL Editor. Preview first, then UPDATE + COMMIT.

-- 0) Confirm Food & Dining category exists
SELECT id, name, user_id, is_system
FROM categories
WHERE name = 'Food & Dining'
ORDER BY user_id NULLS FIRST;

-- 1) PREVIEW rows that will change
SELECT
    t.id,
    t.transaction_date,
    t.type,
    t.amount,
    t.description,
    t.merchant,
    c.name AS current_category
FROM transactions t
LEFT JOIN categories c ON t.category_id = c.id
WHERE (
        t.description ILIKE '%NEW GURU SNACKS%'
     OR t.description ILIKE '%guru snacks%'
     OR t.description ILIKE '%Sunita Laxman Dhanawade%'
     OR t.description ILIKE '%dhanawade%'
     OR t.description ILIKE '%zepto%'
     OR t.merchant ILIKE '%NEW GURU SNACKS%'
     OR t.merchant ILIKE '%guru snacks%'
     OR t.merchant ILIKE '%Sunita Laxman Dhanawade%'
     OR t.merchant ILIKE '%dhanawade%'
     OR t.merchant ILIKE '%zepto%'
)
ORDER BY t.transaction_date DESC;

BEGIN;

UPDATE transactions t
SET category_id = (
    SELECT id
    FROM categories
    WHERE name = 'Food & Dining'
      AND (user_id IS NULL OR user_id = t.user_id)
    ORDER BY user_id NULLS FIRST
    LIMIT 1
)
WHERE (
        t.description ILIKE '%NEW GURU SNACKS%'
     OR t.description ILIKE '%guru snacks%'
     OR t.description ILIKE '%Sunita Laxman Dhanawade%'
     OR t.description ILIKE '%dhanawade%'
     OR t.description ILIKE '%zepto%'
     OR t.merchant ILIKE '%NEW GURU SNACKS%'
     OR t.merchant ILIKE '%guru snacks%'
     OR t.merchant ILIKE '%Sunita Laxman Dhanawade%'
     OR t.merchant ILIKE '%dhanawade%'
     OR t.merchant ILIKE '%zepto%'
);

-- 2) Confirm after update
SELECT
    t.id,
    t.description,
    t.merchant,
    c.name AS category
FROM transactions t
LEFT JOIN categories c ON t.category_id = c.id
WHERE (
        t.description ILIKE '%NEW GURU SNACKS%'
     OR t.description ILIKE '%guru snacks%'
     OR t.description ILIKE '%Sunita Laxman Dhanawade%'
     OR t.description ILIKE '%dhanawade%'
     OR t.description ILIKE '%zepto%'
     OR t.merchant ILIKE '%NEW GURU SNACKS%'
     OR t.merchant ILIKE '%guru snacks%'
     OR t.merchant ILIKE '%Sunita Laxman Dhanawade%'
     OR t.merchant ILIKE '%dhanawade%'
     OR t.merchant ILIKE '%zepto%'
)
ORDER BY t.transaction_date DESC;

-- If the preview/update looks correct:
COMMIT;
-- If not:
-- ROLLBACK;
