-- Existing installs: back up first and pause Gmail sync. Run this migration,
-- then deploy the matching application code, then rerun this migration to catch
-- any transactions imported in between. Safe to rerun.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE categories, transactions IN SHARE ROW EXCLUSIVE MODE;

DO $cc$
DECLARE bad_id integer;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'categories_system_name_key') THEN
        RAISE EXCEPTION 'Apply the category deduplication migration before this migration';
    END IF;

    SELECT id INTO bad_id FROM categories
    WHERE lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))) IN ('credit card bill', 'credit card repayment')
      AND NOT (user_id IS NULL AND is_system IS TRUE AND name = 'Credit Card Bill')
    ORDER BY id LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'Review conflicting credit card category before migration, ID %', bad_id;
    END IF;
END
$cc$;

-- Reuse the existing "Credit Card Bill" system category, or create it.
INSERT INTO categories (user_id, name, color, icon, is_system)
SELECT NULL, 'Credit Card Bill', NULL, '💳', TRUE
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE user_id IS NULL AND name = 'Credit Card Bill')
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE cc_changes (
    id integer PRIMARY KEY,
    old_category_id integer,
    new_category_id integer NOT NULL
) ON COMMIT DROP;

WITH x AS (
    SELECT t.id, t.type, t.category_id, t.is_manual,
           lower(btrim(COALESCE(t.description, ''))) AS d,
           lower(btrim(COALESCE(t.merchant, ''))) AS m,
           a.bank_name,
           c.name AS category_name, c.user_id AS category_user, c.is_system AS category_system
    FROM transactions t
    LEFT JOIN accounts a ON a.id = t.account_id
    LEFT JOIN categories c ON c.id = t.category_id
)
INSERT INTO cc_changes (id, old_category_id, new_category_id)
SELECT x.id, x.category_id,
       (SELECT id FROM categories WHERE user_id IS NULL AND is_system AND name = 'Credit Card Bill')
FROM x
WHERE COALESCE(x.is_manual, FALSE) = FALSE
  -- Preserve every specific category the user or an earlier rule chose.
  AND (x.category_id IS NULL OR
       (x.category_user IS NULL AND x.category_system AND x.category_name IN ('Digital Payments', 'Uncategorized')))
  AND (
      (x.type = 'CREDIT' AND x.bank_name = 'AU Bank'
       AND (x.d ~ '^au bank credit card payment( alert)?$' OR x.d ~ 'payment of[[:space:]]+(rs[.]?|inr|₹)[[:space:]]*[0-9,]+([.][0-9]{1,2})?[[:space:]]+(was|has been)[[:space:]]+credited to your (credit )?card([^a-z0-9]|$)'))
      OR
      (x.type = 'DEBIT' AND x.bank_name IS DISTINCT FROM 'AU Bank'
       AND NOT (x.d ~ '(debited|deducted|spent)[[:space:]]+(from|on)[[:space:]]+your[[:space:]]+([a-z]+[[:space:]]+){0,3}credit card([^a-z0-9]|$)')
       AND NOT (x.m ~ '(debited|deducted|spent)[[:space:]]+(from|on)[[:space:]]+your[[:space:]]+([a-z]+[[:space:]]+){0,3}credit card([^a-z0-9]|$)')
       AND NOT (x.d ~ '^(spent at|refund at)[[:space:]]')
       AND NOT (x.d ~ '^au bank credit card payment( alert)?$' OR x.d ~ 'payment of[[:space:]]+(rs[.]?|inr|₹)[[:space:]]*[0-9,]+([.][0-9]{1,2})?[[:space:]]+(was|has been)[[:space:]]+credited to your (credit )?card([^a-z0-9]|$)')
       AND NOT (x.d ~ '^(payment from|refund at|refund from)([^a-z0-9]|$)|(^|[^a-z0-9])(cashback|refund|refunded|reversal|reversed)([^a-z0-9]|$)')
       AND NOT (x.m ~ '^(payment from|refund at|refund from)([^a-z0-9]|$)|(^|[^a-z0-9])(cashback|refund|refunded|reversal|reversed)([^a-z0-9]|$)')
       AND ((x.d ~ '(^|[^a-z0-9])gokiwi([^a-z0-9]|$)|gokiwitech[.@_]' OR x.d ~ '(^|[^a-z0-9])cred([^a-z0-9]|$)|(^|[^a-z0-9])dreamplug([^a-z0-9]|$)' OR x.d ~ '(^|[^a-z0-9])credit[[:space:]]*card[[:space:]]+(bill|payment|repayment|dues?)([^a-z0-9]|$)' OR x.d ~ '(^|[^a-z0-9])(payment|repayment|paid|transfer|transferred)[[:space:]]+(to|towards|for|of)[[:space:]]+(your[[:space:]]+|my[[:space:]]+)?([a-z]+[[:space:]]+){0,2}credit[[:space:]]*card([^a-z0-9]|$)' OR x.d ~ '(^|[^a-z0-9])cc[[:space:]]*(bill|payment|repayment)([^a-z0-9]|$)' OR x.d ~ '^credit card repayment$')
            OR (x.m ~ '(^|[^a-z0-9])gokiwi([^a-z0-9]|$)|gokiwitech[.@_]' OR x.m ~ '(^|[^a-z0-9])cred([^a-z0-9]|$)|(^|[^a-z0-9])dreamplug([^a-z0-9]|$)' OR x.m ~ '(^|[^a-z0-9])credit[[:space:]]*card[[:space:]]+(bill|payment|repayment|dues?)([^a-z0-9]|$)' OR x.m ~ '(^|[^a-z0-9])(payment|repayment|paid|transfer|transferred)[[:space:]]+(to|towards|for|of)[[:space:]]+(your[[:space:]]+|my[[:space:]]+)?([a-z]+[[:space:]]+){0,2}credit[[:space:]]*card([^a-z0-9]|$)' OR x.m ~ '(^|[^a-z0-9])cc[[:space:]]*(bill|payment|repayment)([^a-z0-9]|$)' OR x.m ~ '^credit card repayment$')))
  );

-- Purchases previously filed as repayments only because their text mentions
-- the credit card used. Move these retail purchases to Shopping so they still count as spending.
WITH purchases AS (
    SELECT t.id
    FROM transactions t
    JOIN categories c ON c.id = t.category_id
    WHERE COALESCE(t.is_manual, FALSE) = FALSE
      AND t.type = 'DEBIT'
      AND t.id IN (2056, 2057, 2058)
      AND c.user_id IS NULL AND c.is_system AND c.name = 'Credit Card Bill'
      AND lower(btrim(COALESCE(t.description, ''))) ~ '(debited|deducted|spent)[[:space:]]+(from|on)[[:space:]]+your[[:space:]]+([a-z]+[[:space:]]+){0,3}credit card([^a-z0-9]|$)'
)
INSERT INTO cc_changes (id, old_category_id, new_category_id)
SELECT t.id, t.category_id,
       (SELECT id FROM categories WHERE user_id IS NULL AND is_system
          AND name = 'Shopping' LIMIT 1)
FROM transactions t JOIN purchases p ON p.id = t.id;

UPDATE transactions t
SET category_id = ch.new_category_id
FROM cc_changes ch
WHERE t.id = ch.id;

SELECT COALESCE(oldc.name, '(none)') AS old_category, newc.name AS new_category, count(*) AS transactions
FROM cc_changes ch
LEFT JOIN categories oldc ON oldc.id = ch.old_category_id
JOIN categories newc ON newc.id = ch.new_category_id
GROUP BY 1, 2
ORDER BY 1, 2;

COMMIT;
