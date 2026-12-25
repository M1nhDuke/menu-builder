# Analytics history is capped in the dashboard, not pruned by plan

Each plan has an analytics history (Free 30 days, Pro 6 months, Business 12 months), but we keep daily scan totals for 12 months for every organization and only limit how far back the dashboard shows them. Pruning by plan would contradict "no data is deleted on a downgrade": scan totals cannot be rebuilt once deleted (ADR 0001), so a Pro organization that lapsed to Free for a week would lose months of history for good. Keeping it also means upgrading reveals history the owner already has.

## Considered Options

- **Prune daily totals to each plan's history** (the original ticket wording): smallest storage, but a short downgrade permanently destroys data the owner paid to collect. Rejected.

## Consequences

- Free organizations store up to 12 months of daily totals they cannot see; per organization this is a few thousand small rows at most.
- The single 12-month pruning in the daily rollup stays the only deletion of scan totals.
