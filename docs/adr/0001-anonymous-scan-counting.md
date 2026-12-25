# Scans are counted anonymously and cannot be recounted

Visitors are recognised by a hash of IP address, user agent and a random salt that changes every restaurant day. Each salt is deleted by the next daily rollup after its day has ended in every time zone (within about a day), and raw scan rows a day later, once rolled up into daily totals. After that, nobody (including us) can link a scan to a person, tell whether two days' scans came from the same visitor, or recount a past day with different rules: daily totals by table, language and menu are all that remains. We chose this so the product can honestly promise "no cookies, no tracking", with no consent banner on the public menu.

## Considered Options

- **Salt derived from a server secret and the date**: needs no storage, but anyone holding the secret can recompute every past hash, so old hashes stay linkable to IP addresses. Rejected.
- **Keeping raw scan rows for the whole analytics history**: would allow new charts (repeat visitors, time of day) over past data, but keeps pseudonymous personal data for up to a year. Rejected; new charts only cover data collected after they ship.

## Consequences

- Any new breakdown must be added as a dimension of the daily totals before it is needed; it cannot be backfilled.
- A rollup bug that miscounts a day cannot be repaired after the raw rows are gone, so the rollup can be re-run safely within those two days.
