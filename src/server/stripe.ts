import Stripe from "stripe";

let client: Stripe | undefined;

// The Stripe API client. Webhook payloads are applied without it (docs/adr/0006).
export function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is not set (see .env.example)");
  return (client ??= new Stripe(process.env.STRIPE_SECRET_KEY));
}
