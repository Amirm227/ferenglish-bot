# Ferenglish bot: Cloudflare deployment roadmap

This roadmap takes the project from the current local workspace to a live
Telegram webhook on Cloudflare Workers.

## Phase 0 — Understand the production pieces

The deployment uses three Cloudflare/Telegram components:

1. **Worker** — runs the TypeScript code whenever Telegram sends an update.
2. **D1 database** — permanently stores registration state and student data.
3. **Worker static assets** — contains the online and offline guide PDFs.

There is no always-running server and no polling process. The Worker starts
only when Telegram calls it.

## Phase 1 — Prepare the workstation

Install Node.js 22 or newer, then open PowerShell in the project directory:

```powershell
node --version
npm install
npx wrangler login
```

`wrangler login` opens Cloudflare authorization in the browser. Confirm the
account that should own the Worker and D1 database.

Before touching Cloudflare, verify the application locally:

```powershell
npm run check
npm test
```

Expected result: TypeScript reports no errors and the integration suite
reports that all mocked Telegram calls passed.

## Phase 2 — Create D1

Create the production database:

```powershell
npx wrangler d1 create ferenglish-bot-db
```

Wrangler prints a database ID similar to a UUID. Open `wrangler.jsonc` and
replace:

```text
REPLACE_WITH_YOUR_D1_DATABASE_ID
```

with that ID. Keep the binding name `DB` and database name
`ferenglish-bot-db` unchanged.

Apply the schema remotely:

```powershell
npm run db:remote
```

The schema creates:

- `users`
- `assessment_answers`
- `referrals`
- `processed_updates`
- `delivery_steps`
- `app_settings`

To inspect the schema later:

```powershell
npx wrangler d1 execute ferenglish-bot-db --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

## Phase 3 — Import the existing registrations

The current registrations and referral were converted into this private file:

```text
migration-data/d1-data.generated.sql
```

It contains personal student information and is excluded by `.gitignore`.
Import it only into the intended production database:

```powershell
npx wrangler d1 execute ferenglish-bot-db --remote --file migration-data/d1-data.generated.sql
```

Verify counts without displaying personal records:

```powershell
npx wrangler d1 execute ferenglish-bot-db --remote --command "SELECT registration_status, COUNT(*) AS count FROM users GROUP BY registration_status; SELECT COUNT(*) AS count FROM referrals;"
```

Do not run the import again after new production registrations begin. It uses
the original row IDs and is intended only for the initial cutover.

## Phase 4 — Configure Worker secrets

These ignored files are already prepared locally:

- `.dev.vars` — local Wrangler development values
- `.secrets.worker.json` — values uploaded during deployment

They contain the bot token, webhook secret, admin IDs, channel IDs, voice
`file_id` values, and referral reward configuration. Never commit, email, or
paste either file into a ticket.

If configuration changes, update the private source values and run:

```powershell
npm run prepare:secrets
```

The script preserves the existing webhook secret so rerunning it does not
silently break Telegram authentication.

## Phase 5 — Deploy the Worker and PDFs

Deploy the code, D1 binding, static PDFs, and secrets:

```powershell
npx wrangler deploy --secrets-file .secrets.worker.json
```

Wrangler prints a URL similar to:

```text
https://ferenglish-bot.YOUR-SUBDOMAIN.workers.dev
```

Check the health endpoint:

```powershell
Invoke-RestMethod https://ferenglish-bot.YOUR-SUBDOMAIN.workers.dev/health
```

Expected response:

```json
{"ok":true,"service":"ferenglish-bot","mode":"telegram-webhook"}
```

The webhook endpoint should return `401 Unauthorized` when called without
Telegram's secret header. That is expected.

## Phase 6 — Switch Telegram to webhook mode

Register the deployed URL:

```powershell
npm run webhook -- https://ferenglish-bot.YOUR-SUBDOMAIN.workers.dev
```

This also configures the three Telegram commands and reports pending updates.
It uses `max_connections: 1` to preserve assessment-answer ordering.

Do not add `--drop-pending` during a normal cutover. Use it only if queued
updates are known to be obsolete and should be discarded.

Telegram does not permit polling and webhooks simultaneously. Registering the
webhook disables `getUpdates` polling for this bot token.

## Phase 7 — Production acceptance test

Use a non-admin Telegram account and test this checklist:

1. Send `/start`.
2. Complete an offline registration and upload a test receipt.
3. Approve it from the payment channel.
4. Confirm the final messages and offline PDF arrive.
5. Complete an online registration.
6. Approve payment and test the relevant age branch.
7. Complete assessment responses.
8. Assign a level from the assessment channel.
9. Submit a schedule and confirm the online PDF/book information.
10. Test `/myreferral` and one referred registration.
11. Confirm final-channel records and free-session counts.

Avoid real payment or student details during acceptance testing.

## Phase 8 — Monitoring

Stream Worker logs during the first live tests:

```powershell
npx wrangler tail
```

In the Cloudflare dashboard, monitor:

- Workers & Pages → `ferenglish-bot` → Metrics and Logs
- D1 → `ferenglish-bot-db` → Metrics
- Worker exceptions and CPU-limit events
- D1 rows read and rows written

Useful database health query:

```powershell
npx wrangler d1 execute ferenglish-bot-db --remote --command "SELECT registration_status, COUNT(*) FROM users GROUP BY registration_status"
```

Never query complete user rows in shared terminals or screenshots because
they contain phone numbers and social-media identifiers.

## Phase 9 — Normal updates

For each code change:

```powershell
npm run check
npm test
npx wrangler deploy --secrets-file .secrets.worker.json
```

For a new D1 schema change:

1. Add the next numbered file under `migrations/`.
2. Test it locally with `npm run db:local`.
3. Apply it remotely with `npm run db:remote`.
4. Deploy the Worker.

Never edit an already-applied migration. Add another numbered migration.

## Phase 10 — Rollback and emergency stop

To stop Telegram delivery immediately:

```powershell
npm run webhook:remove
```

This does not delete the Worker or D1 data. After fixing and redeploying, run
the webhook command from Phase 6 again.

Cloudflare retains Worker deployment versions. If a release is faulty, use
Workers & Pages → Deployments to roll back to the previous known-good version.

D1 provides point-in-time recovery on the Free plan. Prefer that recovery
tool over manual destructive database repairs.

## Free-plan capacity

As of September 2026, the relevant free limits are approximately:

- 100,000 Worker requests per day
- 10 ms Worker CPU per HTTP request
- 128 MB Worker memory
- 50 external subrequests per invocation
- 500 MB per D1 database
- 5 million D1 rows read per day
- 100,000 D1 rows written per day
- 25 MiB per static asset

The Worker bundle is about 89 KiB, and each guide PDF is below 2 MiB. The bot
mainly waits on Telegram and D1 network I/O, which does not consume CPU time
like active computation does.
