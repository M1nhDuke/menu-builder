# A platform admin is our own flag, not Better Auth's admin plugin

The spec named Better Auth's admin plugin (`role = admin`). We use a `platformAdmin` flag on the user instead, set only by `pnpm admin:promote <email>`, and one guard in `src/server` that every admin service opens with. The plugin publishes HTTP endpoints for banning, impersonating, changing roles and deleting users; those would sit beside our domain services and bypass their rules, and impersonation is out of scope. We already had to switch off most of the organization plugin's endpoints for the same reason.

## Considered Options

- **Better Auth admin plugin**: role management and user bans for free, but every endpoint we don't want has to be found and disabled, and admin rules would live partly outside `src/server`.

## Consequences

Banning a user, impersonating one or listing sessions isn't available; if it's ever needed, it's built as a domain service.
