# What the interview asked

The spec (#1) came out of a `/grill-me` interview on 24 December 2026: 29 questions in three rounds, before any code existed. The skill leaves its answers in the conversation, so this list was recovered from the session transcript the next day. The version to use from now on is `/grill-with-docs`, which writes to `GLOSSARY.md` and `docs/adr/` as it goes.

Each question is marked by who could settle it:

- **Mine**: a product or business choice. No amount of reading would have answered it.
- **Agent**: a fact to look up, or a technical default it could have picked and reported.

## Round 1: what is it?

| Question | Settled as | Who |
|---|---|---|
| Does it need a second language such as Go or Python? | No, Next.js only | Agent |
| What does one account own? | An organization with several restaurants, owner and editor roles | Mine |
| Does "multiple languages" mean the app, the menus, or both? | Both; menu translations typed by hand | Mine |
| Stripe, or a reseller that handles VAT for us? | Stripe, we handle VAT | Mine |
| Which auth library, and which ways to sign in? | Better Auth; email and Google | Agent for the library, mine for the sign-in methods |
| What does a QR code point to, given that slugs can be renamed? | A permanent short link ([ADR-0001](adr/0001-qr-codes-encode-a-permanent-short-link.md)) | Mine |
| Where is it hosted? | Vercel, Neon, R2 | Mine |
| Are dish photos in v1? | Yes, one per dish | Mine |
| Who is the "admin dashboard" for: us or the owners? | Both, as two separate things | Mine |

## Round 2: how does it behave?

| Question | Settled as | Who |
|---|---|---|
| Which plans and limits? | Three plans. **I changed** analytics history from 7 days / 90 days / 1 year to 30 days / 6 months / 12 months | Mine |
| Free plan, trial, or both? | Both. **I changed** the trial from 14 to 30 days | Mine |
| What do guests see when the owner stops paying? | The menu stays online ([ADR-0002](adr/0002-public-menu-never-goes-dark-for-billing.md)) | Mine |
| How deep is a menu, and can an item have several prices? | Menu, section, item; several labelled prices | Mine |
| Which allergens? | The 14 in EU law, fixed | Agent |
| Do edits go live at once, or through a publish button? | At once | Mine |
| One design or several themes? | One, with logo, cover and accent colour | Mine |
| Which QR formats? | SVG, PNG and an A4 print page; no logo in the middle | Mine |
| How are scans counted without a cookie banner? | Our own daily-salted hash ([ADR-0004](adr/0004-cookie-free-first-party-scan-analytics.md)) | Agent for the consent rule, mine for accepting what it can't measure |
| Which email provider? | Resend | Agent |
| How much testing? | Service tests plus one browser path | Mine |

## Round 3: what are the edges?

| Question | Settled as | Who |
|---|---|---|
| One domain, or a subdomain per restaurant? | One domain | Mine |
| What does a guest see when a translation is missing? | That item in the restaurant's default language | Mine |
| What can a platform admin do? | Search, grant, extend, suspend; no impersonation | Mine |
| How is abuse limited? | Better Auth's rate limits and CDN caching | Agent |
| What do export and account deletion cover? | JSON export, hard delete including photos | Mine, within what the law requires |
| Which currency are plans sold in? | EUR only; menus can use any currency | Mine |
| Which libraries? | Drizzle, next-intl, dnd-kit and others | Agent |
| In what order is it built? | Five milestones | Mine |
| Is the spec written down before the code? | Yes | Mine |

## What it should have asked and didn't

These came up only while building.

| Question | Found in | What happened |
|---|---|---|
| Can an editor create a restaurant or rename its public address? | Review of #6 | The agent made it owner-only and reported it |
| What if creating the organization fails during sign-up? | Review of #3 | The user was locked out for good; sign-in now repairs it |
| Is a language you write menus in the same thing as a language the app is shown in? | Review of #2 | No. The glossary now has two terms |
| Can MinIO still be pulled for local storage? | #10 | No. SeaweedFS replaced it. The agent could have looked this up before the ticket was written |
