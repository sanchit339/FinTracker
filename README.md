# FinTrack

Personal finance board for Indian bank alerts in Gmail.

FinTrack reads HDFC Bank and AU Bank transaction alert emails from your Gmail, files each transaction, and shows balance, spend, income and categories on one dashboard. It works on desktop and on phones.

![FinTrack](public/og-image.png)

## Features

- **Gmail sync**: read-only access to bank alert senders only. Incremental sync plus a date-range backfill.
- **Dashboard**: total balance, monthly income and expenses, recent activity.
- **Transactions**: search, filter by type, bank, category and date, and recategorize.
- **Analytics**: daily cash flow, category breakdown, fixed vs. variable spend, month-by-month view.
- **Insights** (optional, behind a feature flag): recurring-pattern detection and spending clusters.
- Light and dark themes, responsive layout with a bottom tab bar on phones.

### Supported alert senders

| Bank    | Sender(s)                                                         |
| ------- | ----------------------------------------------------------------- |
| HDFC    | `alerts@hdfcbank.bank.in`                                         |
| AU Bank | `aucreditcard.alerts@aubank.in`, `aucreditcards.alerts@aubank.in`, `creditcard.alerts@aubank.in`, `creditcards.alerts@aubank.in`, `creditcards.alert@aubank.in`, `aucreditcardalerts@au.bank.in`, `aucreditcardsalerts@au.bank.in`, `creditcardalerts@au.bank.in`, `creditcardsalert@au.bank.in`, `creditcardsalerts@au.bank.in`. Since 10 Dec 2026 alerts come from the au.bank.in addresses. Any other AU sender is also picked up when the subject is "AU Bank Credit Card Transaction Alert" or "AU Bank Credit Card Payment Alert". |

Senders are configured in `server/config/gmail.ts`, and parsing lives in `server/services/emailParser.ts`. Adding a bank means adding a sender filter and a parser there. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Tech stack

- **Frontend**: React 18, Vite, Tailwind CSS v4, Radix UI primitives, Recharts
- **Backend**: Express (TypeScript), PostgreSQL (`pg`), JWT auth, Google Gmail API
- **Deploy**: Vercel (frontend + serverless API) with Neon Postgres, or anything that runs Node and Postgres

## Getting started

### Prerequisites

- Node.js 20+
- PostgreSQL 14+ (local, Docker, or a hosted service such as Neon)
- A Google Cloud project with the Gmail API enabled (see [docs/GMAIL_SETUP.md](docs/GMAIL_SETUP.md)). You only need this to sync mail; the app runs without it.

### 1. Install

```bash
git clone https://github.com/sanchit339/FinTracker.git
cd FinTracker
npm install
```

### 2. Configure

```bash
cp .env.example .env
```

Fill in at least the database settings and `JWT_SECRET` (`openssl rand -base64 32`). Every variable is documented in [.env.example](.env.example).

### 3. Create the database schema

```bash
createdb portfoliio_db   # or use your own database name
psql -d portfoliio_db -f server/db/schema.sql
psql -d portfoliio_db -f server/db/add_last_gmail_sync.sql
psql -d portfoliio_db -f server/db/add_insights_tables.sql   # only needed for Insights
```

### 4. Run

```bash
npm run server:dev   # API on http://localhost:3000
npm run dev          # UI on http://localhost:5173 (proxies /api to :3000)
```

Open http://localhost:5173, create an account, then connect Gmail in **Settings**.
Use **Settings → Sync & Backfill** to import older mail from a date range.

### Docker (optional)

`docker-compose up` starts Postgres (with the schema applied), the API and the UI. Set `DB_HOST=postgres` in `.env` when the API runs inside Compose.

To use Insights, also apply `server/db/add_insights_tables.sql` to the Compose database.

## Credit card repayments

Payments towards credit card bills through CRED or Kiwi (GoKiwi), explicit credit card bill payments, and AU Bank card payment alerts are filed under the **Credit Card Bill** system category. Both the bank debit and the corresponding card credit remain visible in Transactions, but neither is counted as spending or income. Purchases made with a credit card still count as spending.

For an existing database, back it up, pause Gmail sync, and apply:

```bash
psql -d portfoliio_db -v ON_ERROR_STOP=1 -f server/db/categorize_credit_card_repayments.sql
```

Then deploy the application. If any transactions were imported before deployment, run the same migration again before resuming normal use. Avoid rerunning it later if you have manually changed the categories of these transactions, because it may reapply the automatic rules.

## Scripts

| Command                | What it does                                  |
| ---------------------- | --------------------------------------------- |
| `npm run dev`          | Vite dev server for the UI                    |
| `npm run server:dev`   | API with auto-reload (`tsx watch`)            |
| `npm run build`        | Production build of the UI into `dist/`       |
| `npm run build:server` | Compile the API to `dist/server`              |
| `npm run server`       | Run the compiled API                          |
| `npm run typecheck`    | Type-check the frontend                       |

## Project layout

```
api/             Vercel serverless entry (wraps the Express app)
server/
  config/        database, Gmail and feature-flag config
  db/            schema.sql and additive migrations
  middleware/    JWT auth
  routes/        REST endpoints (auth, banking, dashboard, analytics, gmail, cron, insights)
  services/      Gmail client, email parsing, sync, insights engines
src/
  components/    pages (Dashboard, Transactions, Analytics, Insights, Settings, Landing, Login)
  components/ui/ shared UI primitives
  lib/           formatting and class-name helpers
docs/            Gmail and Vercel setup guides
```

## Deployment

- Vercel + Neon: [docs/VERCEL_DEPLOYMENT.md](docs/VERCEL_DEPLOYMENT.md)
- Scheduled Gmail sync with GitHub Actions: [.github/GITHUB_ACTIONS_SETUP.md](.github/GITHUB_ACTIONS_SETUP.md)

## Privacy

FinTrack is self-hosted. Your Gmail refresh token and transactions are stored only in the Postgres database you configure. The Gmail integration requests read-only access and only queries the bank alert senders listed above.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. To report a security problem, follow [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)

## Icons

The icons in `src/components/icons/` are from [Lunicons](https://lunicons.app) (free collection, outline style) and are not covered by this project's license. You may use them as part of this project and its forks. To use them anywhere else, get a license at https://lunicons.app/license.
