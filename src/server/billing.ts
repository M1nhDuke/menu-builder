import { eq, isNull } from "drizzle-orm";
import { cacheLife } from "next/cache";
import type Stripe from "stripe";
import { z } from "zod";
import { organization, stripeEvents, subscriptions, user } from "@/db/schema";
import { routing } from "@/i18n/routing";
import { requireOwner } from "./access";
import { appUrl } from "./app-url";
import type { Ctx } from "./context";
import { DomainError } from "./errors";
import { canCheckout, effectivePlanOf, emailOwnersAboutPlan, inGoodStanding, refreshOrganizationMenus } from "./plans";
import { stripe } from "./stripe";

// --- Prices: Stripe holds them; the env names which Stripe price is which plan and interval (docs/adr/0005).

const PRICE_ENV = {
  pro: { month: "STRIPE_PRICE_PRO_MONTHLY", year: "STRIPE_PRICE_PRO_YEARLY" },
  business: { month: "STRIPE_PRICE_BUSINESS_MONTHLY", year: "STRIPE_PRICE_BUSINESS_YEARLY" },
} as const;
type PaidPlan = keyof typeof PRICE_ENV;
type Interval = "month" | "year";

function priceIdOf(plan: PaidPlan, interval: Interval) {
  const id = process.env[PRICE_ENV[plan][interval]];
  if (!id) throw new Error(`${PRICE_ENV[plan][interval]} is not set (see .env.example)`);
  return id;
}

function planOfPrice(priceId: string) {
  for (const plan of ["pro", "business"] as const) {
    for (const interval of ["month", "year"] as const) if (process.env[PRICE_ENV[plan][interval]] === priceId) return { plan, interval };
  }
  return null;
}

// Prices for the Plan page, from Stripe, cached for an hour. Null when Stripe can't be reached: checkout still works.
export async function getPlanPrices() {
  return fetchPlanPrices().catch((e) => {
    console.error("[stripe] prices unavailable:", e);
    return null;
  });
}

async function fetchPlanPrices() {
  "use cache";
  cacheLife("hours");
  const price = async (plan: PaidPlan, interval: Interval) => {
    const p = await stripe().prices.retrieve(priceIdOf(plan, interval));
    return { amount: p.unit_amount ?? 0, currency: p.currency.toUpperCase() };
  };
  const [proMonth, proYear, businessMonth, businessYear] = await Promise.all([
    price("pro", "month"),
    price("pro", "year"),
    price("business", "month"),
    price("business", "year"),
  ]);
  return { pro: { month: proMonth, year: proYear }, business: { month: businessMonth, year: businessYear } };
}

const locale = z.enum(routing.locales);
const checkoutInput = z.object({ plan: z.enum(["pro", "business"]), interval: z.enum(["month", "year"]), locale });
const portalInput = z.object({ locale });

// --- Checkout and billing portal (owners)

async function stripeCustomerOf(ctx: Ctx, orgId: string, userId: string, lang: string) {
  const [row] = await ctx.db.select({ id: subscriptions.stripeCustomerId }).from(subscriptions).where(eq(subscriptions.organizationId, orgId));
  if (row?.id) return row.id;
  const [details] = await ctx.db
    .select({ email: user.email, name: organization.name })
    .from(user)
    .innerJoin(organization, eq(organization.id, orgId))
    .where(eq(user.id, userId));
  const customer = await stripe().customers.create({ email: details.email, name: details.name, preferred_locales: [lang], metadata: { organizationId: orgId } });
  // Two owners clicking at once: the first customer saved wins (the other stays unused in Stripe).
  const [saved] = await ctx.db
    .insert(subscriptions)
    .values({ organizationId: orgId, stripeCustomerId: customer.id })
    .onConflictDoUpdate({ target: subscriptions.organizationId, set: { stripeCustomerId: customer.id, updatedAt: new Date() }, setWhere: isNull(subscriptions.stripeCustomerId) })
    .returning({ id: subscriptions.stripeCustomerId });
  if (saved?.id) return saved.id;
  const [winner] = await ctx.db.select({ id: subscriptions.stripeCustomerId }).from(subscriptions).where(eq(subscriptions.organizationId, orgId));
  return winner.id!;
}

// Returns the Stripe Checkout URL to send the owner to.
export async function openCheckout(ctx: Ctx, input: z.input<typeof checkoutInput>) {
  const { orgId, userId } = await requireOwner(ctx);
  const { plan, interval, locale: lang } = checkoutInput.parse(input);
  if (!canCheckout(await effectivePlanOf(ctx.db, orgId))) throw new DomainError("CHECKOUT_UNAVAILABLE");
  const customer = await stripeCustomerOf(ctx, orgId, userId, lang);
  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: orgId,
    line_items: [{ price: priceIdOf(plan, interval), quantity: 1 }],
    automatic_tax: { enabled: true },
    tax_id_collection: { enabled: true },
    customer_update: { address: "auto", name: "auto" }, // Stripe Tax and VAT IDs need them saved on the customer
    billing_address_collection: "required",
    locale: lang,
    success_url: appUrl(`/${lang}/dashboard/plan`),
    cancel_url: appUrl(`/${lang}/dashboard/plan`),
  });
  return session.url!;
}

// Plan and interval changes, card, invoices and cancellation all happen in Stripe's portal.
export async function openBillingPortal(ctx: Ctx, input: z.input<typeof portalInput>) {
  const { orgId } = await requireOwner(ctx);
  const { locale: lang } = portalInput.parse(input);
  const [row] = await ctx.db.select({ customer: subscriptions.stripeCustomerId }).from(subscriptions).where(eq(subscriptions.organizationId, orgId));
  if (!row?.customer) throw new DomainError("NOT_FOUND");
  const session = await stripe().billingPortal.sessions.create({ customer: row.customer, locale: lang, return_url: appUrl(`/${lang}/dashboard/plan`) });
  return session.url;
}

// --- Webhooks

// Applies one webhook event, idempotently by event ID and ignoring events older than the last one applied (docs/adr/0006).
// System operation: the route has verified Stripe's signature.
export async function applyStripeEvent(ctx: Ctx, event: Stripe.Event) {
  const afterCommit = await ctx.db.transaction(async (tx) => {
    const [fresh] = await tx.insert(stripeEvents).values({ id: event.id }).onConflictDoNothing().returning({ id: stripeEvents.id });
    if (!fresh) return null;
    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        return applySubscription(tx, event.data.object, new Date(event.created * 1000));
      case "invoice.payment_failed":
        return paymentFailed(tx, event.data.object);
      default:
        return null;
    }
  });
  // Menus are refreshed and emails sent only once the change is committed, so a guest never re-caches the old plan.
  await afterCommit?.(ctx.db).catch((e) => console.error(`[stripe] after ${event.type} ${event.id}:`, e));
}

type AfterCommit = ((db: Ctx["db"]) => Promise<void>) | null;
// Stripe fields hold an ID, or the object when expanded.
const idOf = (ref: string | { id?: string } | null | undefined) => (typeof ref === "string" ? ref : (ref?.id ?? ""));

async function rowOfCustomer(db: Ctx["db"], customer: string | { id: string } | null) {
  const [row] = await db.select().from(subscriptions).where(eq(subscriptions.stripeCustomerId, idOf(customer)));
  if (!row) console.warn(`[stripe] unknown customer ${idOf(customer)}`);
  return row;
}

async function applySubscription(db: Ctx["db"], sub: Stripe.Subscription, at: Date): Promise<AfterCommit> {
  const row = await rowOfCustomer(db, sub.customer);
  if (!row) return null;
  const createdAt = new Date(sub.created * 1000);
  if (row.stripeSubscriptionId && row.stripeSubscriptionId !== sub.id) {
    // Another subscription than ours: a late event of an older one changes nothing.
    if (row.stripeSubscriptionCreatedAt && createdAt <= row.stripeSubscriptionCreatedAt) return null;
    if (inGoodStanding(row.status)) {
      // A newer one while ours is paid: two owners checked out at once. Keep ours, undo the other.
      if (inGoodStanding(sub.status)) await cancelAndRefund(sub);
      return null;
    }
    // A newer one after ours ended: the organization subscribed again, and it replaces ours below.
  } else if (row.stripeEventAt && at < row.stripeEventAt) return null;

  // shortcut: one price per subscription (Checkout and the portal only ever set one); revisit if add-ons are sold.
  const item = sub.items.data[0];
  const price = planOfPrice(item.price.id);
  if (!price) throw new Error(`[stripe] subscription ${sub.id} has unknown price ${item.price.id}`); // Stripe retries once the env is fixed
  const paid = inGoodStanding(sub.status);
  await db
    .update(subscriptions)
    .set({
      stripeSubscriptionId: sub.id,
      stripeSubscriptionCreatedAt: createdAt,
      plan: price.plan,
      interval: price.interval,
      amount: item.price.unit_amount,
      status: sub.status,
      currentPeriodEnd: new Date(item.current_period_end * 1000),
      // shortcut: a cancellation set for a custom date shows as the period end; store cancel_at if the portal ever offers that.
      cancelAtPeriodEnd: sub.cancel_at_period_end || sub.cancel_at !== null,
      // Buying during a trial ends it: canceling later never falls back into the rest of it.
      trialEndsAt: paid && row.trialEndsAt && row.trialEndsAt > at ? at : row.trialEndsAt,
      stripeEventAt: at,
      updatedAt: new Date(),
    })
    .where(eq(subscriptions.organizationId, row.organizationId));
  return (db) => refreshOrganizationMenus(db, [row.organizationId]);
}

// Idempotency keys make a retried webhook safe after a partial failure.
async function cancelAndRefund(sub: Stripe.Subscription) {
  const api = stripe();
  await api.subscriptions.cancel(sub.id, {}, { idempotencyKey: `duplicate-cancel-${sub.id}` });
  const invoice = idOf(sub.latest_invoice);
  if (!invoice) return;
  for (const { payment } of (await api.invoicePayments.list({ invoice, status: "paid" })).data) {
    const intent = idOf(payment.payment_intent);
    if (intent) await api.refunds.create({ payment_intent: intent }, { idempotencyKey: `duplicate-refund-${intent}` });
  }
}

// One email on the first failed attempt of a renewal (a card declined at checkout is Checkout's to show);
// Stripe's own failed-payment emails are off (see README).
async function paymentFailed(db: Ctx["db"], invoice: Stripe.Invoice): Promise<AfterCommit> {
  if (invoice.billing_reason !== "subscription_cycle" || invoice.attempt_count !== 1) return null;
  const row = await rowOfCustomer(db, invoice.customer);
  if (!row) return null;
  return (db) => emailOwnersAboutPlan(db, row.organizationId, "paymentFailed");
}
