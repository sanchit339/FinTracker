-- AU Bank does not need a schema migration.
-- accounts.bank_name is VARCHAR(255); the parser writes 'AU Bank'.
-- transactions.email_id already de-dupes Gmail imports in syncService.
--
-- Import AU (and HDFC) mail from 15 Aug with Settings → Sync & Backfill
--   Scope: All Banks (HDFC + AU)
--   From:  2026-08-15
--   To:    today
--   Run Backfill
--
-- After that backfill, check coverage:

SELECT a.bank_name,
       COUNT(*) AS txn_count,
       MIN(t.transaction_date) AS first_txn,
       MAX(t.transaction_date) AS last_txn
FROM transactions t
JOIN accounts a ON a.id = t.account_id
GROUP BY a.bank_name
ORDER BY a.bank_name;

SELECT id, bank_name, account_type, account_number_masked, current_balance
FROM accounts
ORDER BY bank_name, id;
