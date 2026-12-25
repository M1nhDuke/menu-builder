import type Stripe from "stripe";
import { db } from "@/db";
import { applyStripeEvent } from "@/server/billing";
import { stripe } from "@/server/stripe";

// Stripe webhooks: the signature is checked here and only here; applyStripeEvent trusts the event it gets.
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!secret || !signature) return new Response("Missing signature", { status: 400 });
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }
  await applyStripeEvent({ db, actor: null }, event); // throws → 500 → Stripe retries
  return Response.json({ received: true });
}
