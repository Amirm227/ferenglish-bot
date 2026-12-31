# Ferenglish Telegram registration bot

A TypeScript Telegram bot designed for Cloudflare Workers and the Workers Free
plan. It uses Telegram webhooks, Cloudflare D1, and Worker static assets.

## Features

- Online and offline student registration branches
- Payment-receipt review through an admin channel
- Admin payment approval and rejection
- Separate 16+ and under-16 assessment flows
- Voice and text assessment answers
- Admin level selection from A1 through C2
- Schedule and teacher-gender preferences
- Referral codes and free-session rewards
- Final course instructions and PDF delivery
- Database-backed resumable registration state
- Authenticated, duplicate-safe Telegram webhooks
- Stale payment-button protection

## Project layout

```text
src/                         Worker application
migrations/                  D1 schema migrations
public/                      PDFs deployed as Worker assets
scripts/                     Setup and integration tooling
migration-data/              Ignored, private D1 import for existing records
wrangler.jsonc               Production Worker configuration
wrangler.test.jsonc          Isolated integration-test configuration
DEPLOYMENT_ROADMAP.md        Deployment and operations roadmap
```

## Requirements

- Node.js 22 or newer
- A Cloudflare account
- A Telegram bot token

## Verification

```powershell
npm install
npm run check
npm test
```

The integration suite runs a local Worker and a mock Telegram Bot API. It
tests both course types, both assessment age groups, payment and level admin
callbacks, referrals, PDFs, webhook authentication, and duplicate updates.

For deployment, follow [DEPLOYMENT_ROADMAP.md](DEPLOYMENT_ROADMAP.md).
