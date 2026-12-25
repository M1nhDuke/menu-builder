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
- The test database is created by `docker/postgres-init.sql` on the volume's first start only. If `pnpm test` says it does not exist, recreate the volume: `docker compose down -v && docker compose up -d`.
