# Stripe webhooks are applied by event time, never by fetching again

Stripe can deliver webhook events twice and in any order. `applyStripeEvent` drops an event whose ID it has already processed, and it ignores an event older than the last one applied to that subscription (by Stripe's event timestamp). Each event's payload is taken as the subscription's state at that moment, and the webhook stores everything the app needs, including price amount and interval. The app never calls Stripe to fetch the current state. So billing can be tested entirely by feeding recorded payloads, and admin metrics such as MRR come from Postgres alone.

## Considered Options

- **Fetch the subscription from Stripe on every event**: always current and immune to ordering, but every test then needs a mock of the Stripe API, and a Stripe outage stalls webhook processing.

## Consequences

Stripe's event timestamps have one-second resolution, so two events for the same subscription in the same second are applied in arrival order. We accept that rare case rather than add a live fetch for it.
