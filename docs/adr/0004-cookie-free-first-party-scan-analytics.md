# Scan analytics are first-party and cookie-free

Guests should see the menu, not a consent banner. Scans are stored in our own Postgres with a visitor hash made from IP, user agent and a salt that changes every day. No cookie is set, no raw IP is stored and no third-party analytics script runs.

## Consequences

The same guest can't be recognised on two different days, by design. The product can report scans per day, table and language, but never returning guests or unique guests per month.
