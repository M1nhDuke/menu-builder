---
name: domain-service
description: Pattern for domain services, the functions in src/server that hold every business rule. Use when adding or changing one, or when a page, server action or route handler needs a new query, write or permission check.
---

# Domain service

A **domain service** is an exported function in `src/server/` that takes `ctx: Ctx` first. It owns the rule. Pages, server actions and route handlers are adapters: they resolve the session, pass raw input through and translate the error.

## Steps

1. **Guard.** Open with the access check: `requireOwner` for team, billing and restaurant settings; `requireMember` for menu content; `ownedRestaurant` or `ownedItem` when the caller passes an id. Another organization's id is `NOT_FOUND`, exactly like an id that doesn't exist.
2. **Parse in the service.** Every argument goes through a Zod schema in the same module, typed `z.input<typeof schema>`. Values the database already knows (currency, default locale, organization) come from the row, never from the caller. Check that referenced rows exist and throw a `DomainError`, so no raw constraint error reaches the user.
3. **Name the failure.** Expected failures throw `DomainError(code)`. A new code goes in `src/server/errors.ts` and in both `messages/en.json` and `messages/fr.json`.

## Done when

Every service function you added or changed passes all of these. List them by name in your final message.

- It takes `ctx: Ctx` first, and every other argument is parsed by Zod inside the service (an `owned*` lookup counts for its id).
- A test calls it as the owner of another organization and expects a rejection. A public reader with no actor has a test that unknown or hidden data comes back empty instead.
- `pnpm typecheck`, `pnpm lint` and `pnpm test` pass.
