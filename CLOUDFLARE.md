# Cloudflare deployment

The application in `src/` is a native TypeScript Cloudflare Worker:

- Telegram updates arrive at `POST /telegram/webhook`.
- D1 stores students, registration state, assessment answers, referrals,
  delivery checkpoints, and processed Telegram update IDs.
- `X-Telegram-Bot-Api-Secret-Token` authenticates webhook requests.
- PDFs are deployed from `public/` and cached as Telegram `file_id` values
  after their first upload.
- Telegram webhook concurrency is set to one so assessment responses stay in
  order.

See [DEPLOYMENT_ROADMAP.md](DEPLOYMENT_ROADMAP.md) for the complete setup,
deployment, cutover, monitoring, update, and rollback procedure.
