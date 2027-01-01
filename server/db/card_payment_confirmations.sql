-- Card payment confirmations from Kiwi and CRED.
-- These emails name the credit card that a bill payment paid.
-- They are not transactions and must not affect income or spending.
-- Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS card_payment_confirmations (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    email_id VARCHAR(255) NOT NULL,
    provider VARCHAR(20) NOT NULL, -- kiwi | cred
    kind VARCHAR(20) NOT NULL, -- payment | bill_due
    amount DECIMAL(15, 2),
    card_bank VARCHAR(50),
    last4 VARCHAR(4),
    paid_at TIMESTAMP,
    reference VARCHAR(120),
    subject TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT card_payment_confirmations_kind_check CHECK (kind IN ('payment', 'bill_due')),
    CONSTRAINT card_payment_confirmations_user_email_key UNIQUE (user_id, email_id)
);

CREATE INDEX IF NOT EXISTS idx_card_payment_confirmations_user_paid
    ON card_payment_confirmations (user_id, paid_at);
