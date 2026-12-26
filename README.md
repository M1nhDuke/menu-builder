# menu-builder

Restaurant menu QR builder. Spec and tickets for the v1 build: [#1](https://github.com/M1nhDuke/menu-builder/issues/1). Terms: [`GLOSSARY.md`](GLOSSARY.md). Decisions: [`docs/adr/`](docs/adr/). How the coding agent is steered: [`docs/agent-control.md`](docs/agent-control.md).

## Local setup

Requires Node 26, pnpm and Docker.

```sh
cp .env.example .env        # all env vars are documented there
docker compose up -d        # Postgres (app db + test db) and S3 storage
pnpm storage:setup          # create the image bucket (once)
pnpm install
pnpm db:migrate             # apply migrations to the app db
pnpm dev                    # http://localhost:3000
```

Without `RESEND_API_KEY`, verification and password-reset emails are printed to the dev server console (`[email] ... link=...`): open the link to continue.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test                   # Vitest against the real test db; migrates it automatically
```

## Conventions

- Pages and actions get a `Ctx` from `requireSession()` (`src/server/session.ts`), which redirects visitors without a verified session; under `cacheComponents`, call it inside a `<Suspense>` boundary.
- Business logic lives in domain services under `src/server/`; pages, server actions and route handlers stay thin. The pattern and its checklist are in [`.claude/skills/domain-service/SKILL.md`](.claude/skills/domain-service/SKILL.md).
- Schema changes: edit `src/db/schema.ts`, then `pnpm db:generate`. Data/seed migrations: `pnpm db:generate --custom --name <name>`, then write the SQL. Migrations are append-only: a Claude Code hook blocks the agent from editing existing ones.
- Images go straight from the browser to S3-compatible storage through presigned URLs. Locally that is SeaweedFS (MinIO no longer publishes container images); in production, Cloudflare R2: set the `S3_*` variables, make the bucket public (r2.dev or a custom domain, which is `S3_PUBLIC_URL`) and add a CORS rule allowing `PUT` from the app's origin. Tests use their own bucket, created automatically.
- QR scans are logged anonymously (see `docs/adr/0001-anonymous-scan-counting.md`) and rolled up into daily totals by a daily job: Vercel Cron calls `/api/cron/rollup-scans` with `CRON_SECRET` (`vercel.json`). Locally, run `pnpm scans:rollup` against the running app; until then the analytics page counts the raw scans live.
- Stripe (billing, docs/adr/0005 and 0006). In the Stripe dashboard (test mode first):
  - **Products and prices:** Pro and Business, each with a monthly and a yearly EUR price, tax behavior "exclusive" (prices are shown before VAT). Put the four price IDs in the `STRIPE_PRICE_*` variables.
  - **Stripe Tax:** turned on, with your business's registrations.
  - **Customer portal:** allow updating payment methods, viewing invoices, switching between the four prices (upgrades at once with proration, downgrades at the end of the period) and canceling at the end of the period. No refunds.
  - **Revenue recovery:** retries for about two weeks, then **cancel the subscription**. Turn off Stripe's failed-payment emails to customers (the app sends its own); keep receipts.
  - **Webhook endpoint:** `<BETTER_AUTH_URL>/api/stripe/webhook` with `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted` and `invoice.payment_failed`; its signing secret is `STRIPE_WEBHOOK_SECRET`. Locally: `stripe listen --forward-to localhost:3000/api/stripe/webhook`.
- The test database is created by `docker/postgres-init.sql` on the volume's first start only. If `pnpm test` says it does not exist, recreate the volume: `docker compose down -v && docker compose up -d`.
- Admin area (`/en/admin`, docs/adr/0007): make yourself a platform admin with `pnpm admin:promote <email>`. Complimentary plans and trial extensions are granted there. To remove an admin: `UPDATE "user" SET platform_admin = false WHERE email = '<email>';`
