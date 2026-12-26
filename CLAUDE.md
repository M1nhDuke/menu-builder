# menu-builder

Restaurant menu QR builder SaaS. Setup, checks and conventions: `README.md`.

**Work still to build** is GitHub issue #1 and its sub-issues. **Anything already built**: read the code, the only source that is current.

## Docs

- **Issues and PRs**: GitHub Issues on M1nhDuke/menu-builder, through `gh`. Commands: `docs/agents/issue-tracker.md`. Label names: `docs/agents/triage-labels.md`.
- **Terms and decisions**: `GLOSSARY.md` and `docs/adr/`. How to use them: `docs/agents/domain.md`.

## Done means

- `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` all pass. CI skips the build, and only the build catches prerender failures under `cacheComponents` (a component reading request data outside `<Suspense>`, a translated link outside `NextIntlClientProvider`).
- Every new UI string and `DomainError` code is in both `messages/en.json` and `messages/fr.json`, the French written as French rather than copied English.
- A known limit you choose to live with carries `// shortcut: <the limit>, <when to upgrade>`, so it stays findable.

## Tests

- Each test runs inside one transaction that is rolled back, so Postgres `now()` is the same for every write in a test. Set times from the app's clock (`new Date()`) when their order matters.
- `createTestOwner` puts the organization on a complimentary Business plan so limits stay out of the way. A test about plans, limits or billing passes `{ plan: "free" }`.
- `next/cache` is mocked in `test/setup.ts`: assert on `revalidateTag` calls to prove a write reaches public menus. Stripe is faked with `vi.mock("./stripe")` (see `src/server/billing.test.ts`); no test calls the network.

## Gotchas

- **Cache after commit.** Public menus are cached until a write expires their tag (`src/server/cache.ts`). Revalidate once the transaction has committed (`refreshOrganizationMenus(ctx.db, …)` after `ctx.db.transaction` returns); a guest loading the page between the revalidation and the commit re-caches the old menu indefinitely.
- **Suspended organizations stay offline.** Every public read (`getPublicMenu`, `getMenuLocales`, `resolveQrCode`) joins `organization` and keeps rows where `suspendedAt` is null. A new public read does the same.
- **Better Auth stays thin.** Rules live in our services, so plugin endpoints that write are disabled (`disabledOrganizationPaths` in `src/server/auth.ts`); a new plugin gets the same treatment. A user field the app sets itself is declared in `additionalFields` with `input: false`, so no request can set it. `src/db/auth-schema.ts` is CLI-generated: mark hand edits `// Manual:`.
- **Billing follows webhooks.** Subscription state comes only from Stripe webhook payloads, applied by event time (ADR 0006); the app never fetches it back from Stripe.
- **Cold Docker.** Tests and `pnpm dev` need `docker compose up -d`. Right after the containers start, a test run can fail with `socket hang up` while S3 boots: wait a few seconds and rerun.
