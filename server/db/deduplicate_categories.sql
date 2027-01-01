-- Existing installs only. Back up first, pause sync and deploy before enabling
-- category creation. Any exception rolls back the entire cleanup.
BEGIN;
SET LOCAL lock_timeout = '5s';
LOCK TABLE categories, transactions, budgets IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE category_keys ON COMMIT DROP AS
SELECT id, user_id, is_system, name,
       lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))) AS key
FROM categories;

DO $$
DECLARE bad_id integer;
BEGIN
    SELECT id INTO bad_id FROM category_keys
    WHERE key = '' OR is_system IS DISTINCT FROM (user_id IS NULL)
    ORDER BY id LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'Review empty name or inconsistent category ownership, ID %', bad_id;
    END IF;

    SELECT c.id INTO bad_id FROM category_keys c
    WHERE c.user_id IS NOT NULL AND (
        c.key IN ('investment', 'investments', 'uncategorized') OR
        EXISTS (SELECT 1 FROM category_keys s WHERE s.is_system AND s.key = c.key)
    ) ORDER BY c.id LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'Review private category overlapping a system name, ID %', bad_id;
    END IF;

    -- Analytics treats only the literal Investment as invested money.
    -- Never silently move historical spending into that group.
    SELECT id INTO bad_id FROM category_keys
    WHERE is_system AND key IN ('investment', 'investments') AND name <> 'Investment'
    ORDER BY id LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'Review legacy Investment spelling and accounting before cleanup, ID %', bad_id;
    END IF;

    SELECT c.id INTO bad_id FROM category_keys c
    WHERE c.user_id IS NOT NULL AND (
        EXISTS (SELECT 1 FROM transactions t WHERE t.category_id = c.id AND t.user_id IS DISTINCT FROM c.user_id)
        OR EXISTS (SELECT 1 FROM budgets b WHERE b.category_id = c.id AND b.user_id IS DISTINCT FROM c.user_id)
    ) ORDER BY c.id LIMIT 1;
    IF FOUND THEN
        RAISE EXCEPTION 'Review cross-owner category reference, ID %', bad_id;
    END IF;
END $$;

-- Keep the oldest ID and its presentation within each owner, including
-- the shared NULL scope. Keep every budget, even for overlapping periods.
CREATE TEMP TABLE category_redirects ON COMMIT DROP AS
SELECT id, keep_id FROM (
    SELECT id, min(id) OVER (PARTITION BY user_id, key) AS keep_id
    FROM category_keys
) ranked WHERE id <> keep_id;

UPDATE transactions t SET category_id = r.keep_id
FROM category_redirects r WHERE t.category_id = r.id;
UPDATE budgets b SET category_id = r.keep_id
FROM category_redirects r WHERE b.category_id = r.id;
DELETE FROM categories c USING category_redirects r WHERE c.id = r.id;

-- NULL owners need a separate index because ordinary UNIQUE allows multiple NULLs.
CREATE UNIQUE INDEX IF NOT EXISTS categories_system_name_key
    ON categories (lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))))
    WHERE user_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS categories_user_name_key
    ON categories (user_id, lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))))
    WHERE user_id IS NOT NULL;

COMMIT;
