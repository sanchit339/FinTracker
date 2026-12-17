# Contributing to FinTrack

Thanks for helping out. This guide covers how to get set up and what a good pull request looks like.

## Development setup

Follow **Getting started** in the [README](README.md). You need Node.js 20+ and a PostgreSQL database. Gmail credentials are only needed if you work on sync.

## Before you open a pull request

1. Create a branch from `main` (for example `feat/sbi-parser` or `fix/mobile-nav`).
2. Keep the change focused: one feature or fix per pull request.
3. Make sure these all pass:

   ```bash
   npm run typecheck
   npm run build
   npm run build:server
   ```

4. If you change the UI, check it at a phone width (about 360–400px) as well as on desktop, in both light and dark themes.
5. If you change the database, add a new additive SQL file under `server/db/` (use `CREATE ... IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`) and update `schema.sql` so fresh installs match.
6. Describe what changed and how you tested it in the pull request.

## Adding a bank

1. Add the bank's alert sender address(es) to `bankEmailFilters` in `server/config/gmail.ts`.
2. Add a parser for its email format in `server/services/emailParser.ts`.
3. Test with real alert emails, but **never commit real emails, account numbers or other personal data**. Use redacted samples.

## Code style

- TypeScript everywhere; prefer explicit types on public functions.
- Frontend styling uses Tailwind utility classes and the primitives in `src/components/ui/`.
- Use parameterized SQL (`$1`, `$2`, ...). Never build queries by string concatenation.

## Secrets

Never commit `.env`, API keys, database URLs or tokens. Add new configuration to `.env.example` with an empty or placeholder value and a comment.

## Reporting bugs

Open an issue with steps to reproduce, what you expected, and what happened. Screenshots help for UI issues. Redact any financial data.
