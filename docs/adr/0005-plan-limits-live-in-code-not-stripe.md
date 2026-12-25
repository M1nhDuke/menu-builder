# Plan limits live in code, not in Stripe

Stripe knows the price and the subscription status. What a plan allows is defined in one TypeScript config, and one module works out the effective plan from the subscription, the trial and any complimentary plan. Trials and complimentary plans never go through Stripe, so Stripe metadata could not be the full answer, and limits in code can be tested without calling Stripe.

## Consequences

Changing a limit is a deploy, not a dashboard edit.
