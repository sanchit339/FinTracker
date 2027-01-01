# Card payment confirmations

Kiwi and CRED confirmation emails name the credit card that a bill payment paid. FinTracker stores them in `card_payment_confirmations`. They are not transactions, so income, spending, and the separate credit-card repayment line stay unchanged.

## What is stored

| Source | Sender | Subject | Fields |
|---|---|---|---|
| Kiwi payment | Kiwi <billreminder@kiwiclub.co.in> | Yay! Your <bank> Credit Card bill is paid | bank, amount, email time. No last 4, no UTR. |
| Kiwi bill due | Kiwi <billreminder@kiwiclub.co.in> | Your <bank> Credit Card Bill is due on DD-MM-YYYY | bank and last 4, for example AU 3150, HDFC 9673, Axis 6560. Not a payment. |
| CRED payment | CRED <protect@cred.club> | your credit card bill payment was successful | bank, last 4, amount paid, payment date, Order ID, UTR. |

## Deploy order

1. Apply `server/db/card_payment_confirmations.sql`. It is idempotent.
2. Deploy the application.
3. Backfill confirmations for the repayment history:

```http
POST /api/gmail/sync-backfill
{ "mode": "confirmations", "since": "2026-01-01", "until": "2027-01-02" }
```

`mode: "all"` also ingests these emails after the bank alerts. Normal Gmail sync ingests new confirmation emails from the connected mailbox. The confirmations backfill does not create transactions.

## Matching

- A CRED or GoKiwi bank debit is matched to an unused payment confirmation with the same amount, or an amount within ₹50, and within 30 minutes. A reference is used when the bank description contains it.
- A bank debit and an AU card-side payment alert are the same payment when the amounts match within 15 minutes, or when the amounts differ by at most ₹50 and the records are within 2 minutes. The payment is counted once, using the AU alert amount.
- When a matched confirmation names the card, the bank debit is assigned to that card. Bill-due emails supply the last 4 digits when the payment email does not.
- A repayment that still cannot be tied to a card stays in Unassigned card.
