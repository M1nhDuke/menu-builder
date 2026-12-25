import { eq } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import type Stripe from "stripe";
import { vi } from "vitest";
import { subscriptions, user } from "@/db/schema";
import { actingAs, createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import { applyStripeEvent, openBillingPortal, openCheckout } from "./billing";
import { createRestaurant, getPublicMenu } from "./catalog";
import type { Ctx } from "./context";
import { sendEmail } from "./email";
import { grantComplimentaryPlan, getPlanUsage, startTrial } from "./plans";
import { acceptInvitation, inviteMember } from "./team";

// Only the Stripe API is faked: it is the system boundary. Webhook payloads are fed in as Stripe sends them.
const fake = vi.hoisted(() => ({
  customers: { create: vi.fn(async () => ({ id: "cus_new" })) },
  checkout: { sessions: { create: vi.fn(async () => ({ url: "https://checkout.stripe.test/s" })) } },
  billingPortal: { sessions: { create: vi.fn(async () => ({ url: "https://billing.stripe.test/p" })) } },
  subscriptions: { cancel: vi.fn(async () => ({})) },
  invoicePayments: { list: vi.fn(async () => ({ data: [{ payment: { type: "payment_intent", payment_intent: "pi_second" } }] })) },
  refunds: { create: vi.fn(async () => ({})) },
}));
vi.mock("./stripe", () => ({ stripe: () => fake }));
vi.mock("./email", async (original) => ({ ...(await original<typeof import("./email")>()), sendEmail: vi.fn() }));

for (const [name, id] of Object.entries({
  STRIPE_PRICE_PRO_MONTHLY: "price_pro_month",
  STRIPE_PRICE_PRO_YEARLY: "price_pro_year",
  STRIPE_PRICE_BUSINESS_MONTHLY: "price_business_month",
  STRIPE_PRICE_BUSINESS_YEARLY: "price_business_year",
})) vi.stubEnv(name, id);

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

async function editorOf(ctx: Ctx, owner: Awaited<ReturnType<typeof createTestOwner>>) {
  const editor = await createTestOwner(ctx);
  await acceptInvitation(editor.ctx, await inviteMember(owner.ctx, { email: editor.email, role: "editor", locale: "fr" }));
  return actingAs(ctx, editor.id, owner.orgId);
}

describe("checkout", () => {
  test("an owner on Free opens checkout for a plan and interval, VAT added by Stripe; the organization is one Stripe customer", async ({ ctx }) => {
    const owner = await createTestOwner(ctx, { plan: "free" });
    expect(await openCheckout(owner.ctx, { plan: "business", interval: "year", locale: "fr" })).toBe("https://checkout.stripe.test/s");
    expect(fake.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "subscription",
        customer: "cus_new",
        line_items: [{ price: "price_business_year", quantity: 1 }],
        automatic_tax: { enabled: true },
        tax_id_collection: { enabled: true },
      }),
    );

    await openCheckout(owner.ctx, { plan: "pro", interval: "month", locale: "fr" });
    expect(fake.customers.create).toHaveBeenCalledTimes(1);
  });

  test("allowed during a trial, refused on a complimentary plan or with a subscription in good standing", async ({ ctx }) => {
    const owner = await createTestOwner(ctx, { plan: "free" });
    await startTrial(owner.ctx);
    await openCheckout(owner.ctx, { plan: "pro", interval: "month", locale: "en" });

    await ctx.db.update(subscriptions).set({ plan: "pro", status: "active" }).where(eq(subscriptions.organizationId, owner.orgId));
    await expect(openCheckout(owner.ctx, { plan: "business", interval: "month", locale: "en" })).rejects.toMatchObject({ code: "CHECKOUT_UNAVAILABLE" });
    expect((await getPlanUsage(owner.ctx)).canCheckout).toBe(false);

    const comped = await createTestOwner(ctx, { plan: "free" });
    await grantComplimentaryPlan(ctx, comped.orgId, "pro", inDays(10));
    await expect(openCheckout(comped.ctx, { plan: "pro", interval: "month", locale: "en" })).rejects.toMatchObject({ code: "CHECKOUT_UNAVAILABLE" });
  });

  test("only owners open checkout or the billing portal", async ({ ctx }) => {
    const owner = await createTestOwner(ctx, { plan: "free" });
    await grantComplimentaryPlan(ctx, owner.orgId, "pro", inDays(10)); // a seat for the editor
    const editor = await editorOf(ctx, owner);
    await expect(openCheckout(editor, { plan: "pro", interval: "month", locale: "en" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(openBillingPortal(editor, { locale: "en" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  test("the billing portal opens once the organization is a Stripe customer", async ({ ctx }) => {
    const owner = await createTestOwner(ctx, { plan: "free" });
    await expect(openBillingPortal(owner.ctx, { locale: "en" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await openCheckout(owner.ctx, { plan: "pro", interval: "month", locale: "en" });
    expect(await openBillingPortal(owner.ctx, { locale: "en" })).toBe("https://billing.stripe.test/p");
    expect(fake.billingPortal.sessions.create).toHaveBeenCalledWith(expect.objectContaining({ customer: "cus_new" }));
  });
});

// --- Webhook payloads, in the shape Stripe sends them (API 2026-12-16)

const T0 = Math.floor(Date.UTC(2026, 11, 1) / 1000); // seconds, like Stripe
const DAY = 86_400;
const PRO_MONTH = { id: "price_pro_month", unit_amount: 900, recurring: { interval: "month" } };
const BUSINESS_YEAR = { id: "price_business_year", unit_amount: 29000, recurring: { interval: "year" } };

function subscription(customer: string, over: Record<string, unknown> = {}, price: object = PRO_MONTH) {
  return {
    id: "sub_first",
    object: "subscription",
    customer,
    status: "active",
    created: T0,
    cancel_at_period_end: false,
    cancel_at: null,
    latest_invoice: "in_first",
    items: { object: "list", data: [{ id: "si_1", object: "subscription_item", price, current_period_end: T0 + 30 * DAY }] },
    ...over,
  };
}
let eventCount = 0;
function event(type: string, object: object, created: number, id = `evt_${++eventCount}`) {
  return { id, object: "event", type, created, data: { object }, livemode: false, pending_webhooks: 1, request: null } as unknown as Stripe.Event;
}

// An organization on Free that has opened checkout once, so Stripe knows it as a customer.
async function customer(ctx: Ctx) {
  const owner = await createTestOwner(ctx, { plan: "free" });
  const id = `cus_${owner.orgId}`;
  await ctx.db.insert(subscriptions).values({ organizationId: owner.orgId, stripeCustomerId: id });
  return { owner, id };
}

describe("subscription webhooks", () => {
  test("a new subscription gives the organization its plan at once and refreshes its menus", async ({ ctx }) => {
    const { owner, id } = await customer(ctx);
    const restaurantId = await createRestaurant(owner.ctx, { name: "Bistro", slug: "bistro", currency: "EUR", defaultLocale: "fr" });
    vi.mocked(revalidateTag).mockClear();
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id, {}, BUSINESS_YEAR), T0));
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "business", source: "subscription", canCheckout: false });
    expect(revalidateTag).toHaveBeenCalledWith(`restaurant:${restaurantId}`, { expire: 0 });
  });

  test("buying during a trial ends the trial: canceling later falls to Free, not back into the trial", async ({ ctx }) => {
    const { owner, id } = await customer(ctx);
    await startTrial(owner.ctx);
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id), T0));
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "pro", source: "subscription", trialEndsAt: new Date(T0 * 1000), canStartTrial: false });

    await applyStripeEvent(ctx, event("customer.subscription.deleted", subscription(id, { status: "canceled" }), T0 + 40 * DAY));
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "free", source: "free", canStartTrial: false });
  });

  test("an event older than the last one applied changes nothing; a redelivered event is applied once", async ({ ctx }) => {
    const { owner, id } = await customer(ctx);
    const created = event("customer.subscription.created", subscription(id), T0);
    await applyStripeEvent(ctx, event("customer.subscription.updated", subscription(id, {}, BUSINESS_YEAR), T0 + 60));
    await applyStripeEvent(ctx, created); // arrives late
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "business" });

    const canceled = event("customer.subscription.deleted", subscription(id, { status: "canceled" }), T0 + 120);
    await applyStripeEvent(ctx, canceled);
    await applyStripeEvent(ctx, canceled);
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "free" });
  });

  test("a scheduled cancellation keeps the plan until the period ends", async ({ ctx }) => {
    const { owner, id } = await customer(ctx);
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id), T0));
    await applyStripeEvent(ctx, event("customer.subscription.updated", subscription(id, { cancel_at_period_end: true }), T0 + DAY));
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "pro", source: "subscription", cancelAtPeriodEnd: true, until: new Date((T0 + 30 * DAY) * 1000) });
  });

  test("a second subscription bought while the first is in good standing is canceled and refunded", async ({ ctx }) => {
    const { owner, id } = await customer(ctx);
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id), T0));
    const second = subscription(id, { id: "sub_second", created: T0 + 30, latest_invoice: "in_second" }, BUSINESS_YEAR);
    await applyStripeEvent(ctx, event("customer.subscription.created", second, T0 + 30));

    expect(fake.subscriptions.cancel).toHaveBeenCalledWith("sub_second", {}, expect.anything());
    expect(fake.invoicePayments.list).toHaveBeenCalledWith(expect.objectContaining({ invoice: "in_second" }));
    expect(fake.refunds.create).toHaveBeenCalledWith({ payment_intent: "pi_second" }, expect.anything());
    await applyStripeEvent(ctx, event("customer.subscription.deleted", { ...second, status: "canceled" }, T0 + 40));
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "pro", source: "subscription" });
  });

  test("subscribing again after canceling is a normal new subscription", async ({ ctx }) => {
    const { owner, id } = await customer(ctx);
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id), T0));
    await applyStripeEvent(ctx, event("customer.subscription.deleted", subscription(id, { status: "canceled" }), T0 + DAY));
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id, { id: "sub_again", created: T0 + 2 * DAY }, BUSINESS_YEAR), T0 + 2 * DAY));
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "business", source: "subscription" });
    expect(fake.subscriptions.cancel).not.toHaveBeenCalled();
  });

  test("a late event from an earlier subscription that has since ended changes nothing and refunds nothing", async ({ ctx }) => {
    const { owner, id } = await customer(ctx);
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id), T0));
    await applyStripeEvent(ctx, event("customer.subscription.deleted", subscription(id, { status: "canceled" }), T0 + DAY));
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id, { id: "sub_again", created: T0 + 2 * DAY }, BUSINESS_YEAR), T0 + 2 * DAY));
    await applyStripeEvent(ctx, event("customer.subscription.updated", subscription(id, { cancel_at_period_end: true }), T0 + 60)); // delivered days late
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "business", cancelAtPeriodEnd: false });
    expect(fake.subscriptions.cancel).not.toHaveBeenCalled();
    expect(fake.refunds.create).not.toHaveBeenCalled();
  });

  test("Checkout creates the subscription incomplete; it counts once Stripe marks it active", async ({ ctx }) => {
    const { owner, id } = await customer(ctx);
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id, { status: "incomplete" }), T0));
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "free" });
    await applyStripeEvent(ctx, event("customer.subscription.updated", subscription(id), T0 + 5));
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "pro", source: "subscription" });
  });

  test("events for a customer this app doesn't know are ignored", async ({ ctx }) => {
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription("cus_unknown"), T0));
  });
});

describe("failed payments", () => {
  const invoice = (customer: string, attempt_count: number, billing_reason = "subscription_cycle") => ({
    id: "in_renewal",
    object: "invoice",
    customer,
    attempt_count,
    billing_reason,
    status: "open",
  });

  test("the first failed renewal attempt emails every owner in their language, once; retries send nothing", async ({ ctx }) => {
    const { owner, id } = await customer(ctx);
    await ctx.db.update(user).set({ locale: "fr" }).where(eq(user.id, owner.id));
    await applyStripeEvent(ctx, event("invoice.payment_failed", invoice(id, 1, "subscription_create"), T0 - 60)); // card declined at checkout: not a renewal
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id), T0));

    const first = event("invoice.payment_failed", invoice(id, 1), T0 + 30 * DAY);
    await applyStripeEvent(ctx, first);
    await applyStripeEvent(ctx, first); // redelivered
    await applyStripeEvent(ctx, event("invoice.payment_failed", invoice(id, 2), T0 + 33 * DAY));
    expect(vi.mocked(sendEmail).mock.calls.map(([kind, { to, locale, url }]) => ({ kind, to, locale, url }))).toEqual([
      { kind: "paymentFailed", to: owner.email, locale: "fr", url: expect.stringContaining("/fr/dashboard/plan") },
    ]);
  });

  test("while Stripe retries the plan stays; when retries run out the organization is on Free and its menu stays online", async ({ ctx }) => {
    const { owner, id } = await customer(ctx);
    await createRestaurant(owner.ctx, { name: "Bistro", slug: "bistro", currency: "EUR", defaultLocale: "fr" });
    await applyStripeEvent(ctx, event("customer.subscription.created", subscription(id), T0));
    expect((await getPublicMenu(ctx, "bistro"))!.showBadge).toBe(false);

    await applyStripeEvent(ctx, event("customer.subscription.updated", subscription(id, { status: "past_due" }), T0 + 30 * DAY));
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "pro", source: "subscription", paymentFailing: true });

    await applyStripeEvent(ctx, event("customer.subscription.deleted", subscription(id, { status: "canceled" }), T0 + 44 * DAY));
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "free", source: "free", paymentFailing: false, canCheckout: true });
    const menu = await getPublicMenu(ctx, "bistro");
    expect(menu).not.toBeNull();
    expect(menu!.showBadge).toBe(true);
  });
});
