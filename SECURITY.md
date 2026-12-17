# Security Policy

FinTrack handles bank transaction data and Gmail OAuth tokens, so security reports are taken seriously.

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Instead, use GitHub's private vulnerability reporting: open the repository's **Security** tab and choose **Report a vulnerability**.

Include what you found, how to reproduce it, and the impact you expect. You should get a response within a few days.

## Running your own instance safely

- Generate unique values for `JWT_SECRET` and `CRON_SECRET` (`openssl rand -base64 32`).
- Keep `.env` out of version control (it is in `.gitignore`).
- Use TLS for your database connection in production (`?sslmode=require`).
- Set `FRONTEND_URL` so CORS only allows your own frontend.
