# Menu QR Builder — Spec

> **Working spec for the v1 build, not documentation.** It is the short local copy of issue [#1](https://github.com/M1nhDuke/menu-builder/issues/1) and describes intent, so parts of it are already behind the code. For anything already built, read the code. When #1 closes, this file is marked superseded and no longer maintained.

Restaurant owners enter dishes, prices and allergens; get a mobile menu page and printable QR codes. QR codes encode a stable URL, so price changes never require reprinting.

## Stack

- Next.js (App Router) + TypeScript, full-stack. No second runtime in v1.
- PostgreSQL (Neon in prod, docker-compose locally) via **Drizzle ORM** + drizzle-kit.
- **Better Auth** (email+password with verification, Google; organizations + admin plugins; built-in rate limiting).
- **Stripe** (Checkout, Customer Portal, webhooks, Stripe Tax). Plans sold in EUR only.
- **Resend** + `@react-email/render` with plain JSX templates, strings from the next-intl message files (EN/FR). `@react-email/components` is deprecated upstream, so no component library.
- **Cloudflare R2** for logos, covers and dish photos (direct upload via presigned PUT with signed type and length, 5 MB cap, JPEG/PNG/WebP verified by signature bytes). Local development uses SeaweedFS as the S3-compatible store (MinIO stopped publishing container images).
- Tailwind + shadcn/ui, next-intl, dnd-kit, `qrcode`, Recharts, Zod, pnpm.
- Hosting: Vercel.
- Tests: Vitest (logic), Playwright (one happy path), GitHub Actions CI.

## Tenancy & roles

User ↔ Organization (membership, role `owner` | `editor`) → Restaurants → Menus → Sections → Items.
Platform admin = `user.role = 'admin'`, set by seed script.

## Data model (core)

- **restaurant**: org_id, slug (globally unique, renamable), name, currency (ISO 4217), default_locale, enabled_locales[], logo, cover, accent_color, contact/hours, suspended_at.
- **menu**: restaurant_id, position, translations (name).
- **section**: menu_id, position, translations (name, description).
- **item**: section_id, position, photo, allergens[] (EU 14), dietary_tags[], status (`available` | `sold_out` | `hidden`), translations (name, description).
- **item_price**: item_id, position, amount (integer minor units), label translations (e.g. "Glass"/"Verre"). One or more per item.
- **translation rows** keyed by (entity, locale). **locales** table: adding a language = a row + a UI messages JSON file. No schema migration.
- **qr_code**: short_id (immutable), restaurant_id, optional menu_id, optional table_label.
- **scan_event**: qr/restaurant, menu, table_label, locale, day, visitor_hash = hash(ip + ua + daily-rotating salt). Deduped per visitor per day. No cookies.
- **analytics_daily**: rollup feeding charts; pruned per plan retention.
- **subscription**: org_id, stripe ids, plan, status, period end, trial_end, comp flag (admin-granted).

Allergens (fixed constant, translated, iconified): gluten, crustaceans, eggs, fish, peanuts, soy, milk, nuts, celery, mustard, sesame, sulphites, lupin, molluscs.
Dietary tags (fixed): vegetarian, vegan, gluten-free, spicy, halal.

## Plans (limits live in a single TS config; Stripe only holds prices + status)

| | Free | Pro (~€9/mo) | Business (~€29/mo) |
|---|---|---|---|
| Restaurants | 1 | 1 | 5 |
| Menus / restaurant | 1 | ∞ | ∞ |
| Dishes | 30 | ∞ | ∞ |
| Languages | 1 | all | all |
| Photos | no | yes | yes |
| Team seats | 1 | 2 | 10 |
| Analytics history | 30 days | 6 months | 12 months |
| "Powered by" badge | shown | removed | removed |

Monthly + yearly (~2 months free). Prices are placeholders.

- Free forever + **30-day Pro trial, no card**, started in-app; one trial per org; falls back to Free.
- **Public menu never goes dark** for billing reasons. Over limit → editor read-only for over-limit items (no creating); excess restaurants/menus stay public but badge returns and extra languages/photos are hidden.
- Failed payment → Stripe dunning (~2 weeks) → Free. Never delete data on downgrade.
- Only exception to "never dark": admin **suspension** (abuse) → public page shows "unavailable".

## i18n

- App UI in EN/FR (next-intl).
- Menu content entered manually per locale (auto-translate later).
- Public page: language from browser `Accept-Language`, plus switcher; falls back per item to the restaurant default locale. Editor flags missing translations.

## Editing & public page

- Live saves (no draft/publish); public page statically cached and revalidated by tag on save.
- Drag-and-drop reorder for sections and items.
- One mobile template; branding = logo, cover, accent color, contact/hours.

## URLs

- `/` marketing · `/dashboard/...` owner app · `/admin/...` platform admin
- `/m/{slug}` public menu · `/q/{shortId}` QR redirect (logs scan, survives slug renames)
- Custom domains/subdomains: not v1.

## QR

SVG + PNG download; print page (A4 table cards via print CSS). Options: foreground color, table label. No center logo in v1.

## Analytics

- Owner: scans per day, per table, per language. (Per-dish views: later.)
- Admin: signups/day, active orgs, paid conversions, MRR (from synced subscriptions), total scans.

## Admin

List/search users & orgs (plan, signup, last active); view org restaurants + subscription; extend trial / grant comp plan; suspend org. No impersonation in v1.

## Email (Resend)

Verification, team invite, trial ending, payment failed. Stripe sends receipts/dunning.

## Security / abuse / GDPR

- Better Auth rate limiting on auth routes; CDN caching for `/m` and `/q`; Zod at every server boundary; upload type/size limits. No CAPTCHA/Redis unless needed.
- Owner can export data (JSON) and hard-delete account (cancels Stripe sub, deletes rows + R2 photos).
- Placeholder privacy policy and terms pages.

## Milestones (stop for review after each)

1. **Foundation** — scaffold, docker-compose Postgres, Drizzle schema, Better Auth (email + Google), orgs + invites, EN/FR UI.
2. **Menu core** — editor (restaurants/menus/sections/items/prices/allergens/photos/reorder) + cached public menu with language switcher.
3. **QR + analytics** — `/q` redirect, scan logging, QR downloads + print page, owner analytics charts.
4. **Billing** — Stripe Checkout/Portal/webhooks, plan limit enforcement, trial, downgrade rules, emails.
5. **Admin + hardening** — admin dashboard, suspension, GDPR export/delete, legal pages, Playwright E2E, CI.

## Out of scope for v1

Second backend language, auto-translation, custom domains, multiple themes/custom CSS, menu schedules, modifiers/combos, QR center logo, impersonation, per-dish analytics, online ordering.

## Needed from owner (later milestones)

Stripe test keys, Google OAuth credentials, Resend API key, R2 credentials, Neon database URL.
