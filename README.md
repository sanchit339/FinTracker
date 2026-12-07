# FinTrack

Personal board for HDFC and AU bank alerts from Gmail.

FinTrack reads transaction emails, files each rupee, and shows balance, spend, and categories on one dashboard.

![FinTrack](public/og-image.png)

## Run locally

```bash
npm install
cp .env.example .env   # add DATABASE_URL, JWT_SECRET, Gmail OAuth
npm run server:dev     # API on :3000
npm run dev            # UI on :5173
```

Open http://localhost:5173, create an account, then connect Gmail in Settings.

## What it syncs

- HDFC: `alerts@hdfcbank.bank.in` only
- AU Bank: `aucreditcard.alerts@aubank.in`, `creditcards.alerts@aubank.in`

Use **Settings → Sync & Backfill** to import from a date (default 15 Aug).

## Link previews

Sharing the GitHub or site URL on WhatsApp, iMessage, Slack, or X uses `public/og-image.png` via Open Graph tags in `index.html`.

## Stack

Vite + React, Express, PostgreSQL, Gmail API.
