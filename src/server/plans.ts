import { and, count, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";
import { z } from "zod";
import { invitation, items, member, menus, organization, restaurants, sections, subscriptions, user } from "@/db/schema";
import { PLANS, TRIAL, type PlanId, type PlanLimits } from "@/lib/plans";
import { requireOwner } from "./access";
import { appUrl } from "./app-url";
import { revalidateRestaurant } from "./cache";
import type { Ctx } from "./context";
import { emailLocale, sendEmail } from "./email";
import { DomainError } from "./errors";

// --- Effective plan: complimentary > paid subscription in good standing > trial > Free.

type SubscriptionState = Pick<
  typeof subscriptions.$inferSelect,
  "plan" | "status" | "currentPeriodEnd" | "cancelAtPeriodEnd" | "trialEndsAt" | "complimentaryPlan" | "complimentaryEndsAt"
>;
export type EffectivePlan = { plan: PlanId; source: "free" | "complimentary" | "trial" | "subscription"; until?: Date | null };

// past_due keeps the plan while the payment provider retries; canceled/unpaid end it.
const GOOD_STANDING = new Set(["active", "trialing", "past_due"]);
export const inGoodStanding = (status: string | null | undefined) => !!status && GOOD_STANDING.has(status);

export function resolveEffectivePlan(sub: SubscriptionState | null, now = new Date()): EffectivePlan {
  if (sub?.complimentaryPlan && (!sub.complimentaryEndsAt || sub.complimentaryEndsAt > now)) return { plan: sub.complimentaryPlan, source: "complimentary", until: sub.complimentaryEndsAt };
  if (sub?.plan && inGoodStanding(sub.status)) return { plan: sub.plan, source: "subscription", until: sub.cancelAtPeriodEnd ? sub.currentPeriodEnd : null };
  if (sub?.trialEndsAt && sub.trialEndsAt > now) return { plan: "pro", source: "trial", until: sub.trialEndsAt };
  return { plan: "free", source: "free" };
}

export async function effectivePlanOf(db: Ctx["db"], orgId: string) {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, orgId));
  const effective = resolveEffectivePlan(sub ?? null);
  return { ...effective, limits: PLANS[effective.plan], subscription: sub ?? null };
}

// Checkout is for organizations not already paying or on a complimentary plan; changes go through the billing portal.
export const canCheckout = (effective: EffectivePlan) => effective.source === "free" || effective.source === "trial";

export const limitsOf = async (db: Ctx["db"], orgId: string) => (await effectivePlanOf(db, orgId)).limits;

// --- Usage counts (shared by enforcement and the Plan page)

const countRestaurants = async (db: Ctx["db"], orgId: string) =>
  (await db.select({ n: count() }).from(restaurants).where(eq(restaurants.organizationId, orgId)))[0].n;

const countMenus = async (db: Ctx["db"], restaurantId: string) =>
  (await db.select({ n: count() }).from(menus).where(eq(menus.restaurantId, restaurantId)))[0].n;

// Hidden dishes count too, so hiding and unhiding cannot get around the limit.
const countDishes = async (db: Ctx["db"], restaurantId: string) =>
  (
    await db
      .select({ n: count() })
      .from(items)
      .innerJoin(sections, eq(sections.id, items.sectionId))
      .innerJoin(menus, eq(menus.id, sections.menuId))
      .where(eq(menus.restaurantId, restaurantId))
  )[0].n;

// Members plus pending, unexpired invitations.
async function countSeats(db: Ctx["db"], orgId: string) {
  const [members] = await db.select({ n: count() }).from(member).where(eq(member.organizationId, orgId));
  const [pending] = await db
    .select({ n: count() })
    .from(invitation)
    .where(and(eq(invitation.organizationId, orgId), eq(invitation.status, "pending"), gt(invitation.expiresAt, new Date())));
  return members.n + pending.n;
}

// --- Enforcement: only adding more is ever blocked; editing and deleting always work.
// shortcut: counts are read before the insert without a lock, so two simultaneous adds can go one over; lock per organization if that ever matters.

type CountedLimit = "restaurants" | "menusPerRestaurant" | "dishesPerRestaurant" | "seats";
const LIMIT_ERRORS = {
  restaurants: "LIMIT_RESTAURANTS",
  menusPerRestaurant: "LIMIT_MENUS",
  dishesPerRestaurant: "LIMIT_DISHES",
  seats: "LIMIT_SEATS",
} as const;

async function assertRoomFor(db: Ctx["db"], orgId: string, limit: CountedLimit, used: number) {
  if (used >= (await limitsOf(db, orgId))[limit]) throw new DomainError(LIMIT_ERRORS[limit]);
}

export const assertCanAddRestaurant = async (db: Ctx["db"], orgId: string) =>
  assertRoomFor(db, orgId, "restaurants", await countRestaurants(db, orgId));
export const assertCanAddMenu = async (db: Ctx["db"], orgId: string, restaurantId: string) =>
  assertRoomFor(db, orgId, "menusPerRestaurant", await countMenus(db, restaurantId));
export const assertCanAddDish = async (db: Ctx["db"], orgId: string, restaurantId: string) =>
  assertRoomFor(db, orgId, "dishesPerRestaurant", await countDishes(db, restaurantId));
export const assertCanAddSeat = async (db: Ctx["db"], orgId: string) => assertRoomFor(db, orgId, "seats", await countSeats(db, orgId));

// A new set of languages is fine within the limit, or if it adds nothing (an over-limit org removing some).
export async function assertLanguagesAllowed(db: Ctx["db"], orgId: string, current: string[], wanted: string[]) {
  if (wanted.length > (await limitsOf(db, orgId)).languages && !wanted.every((l) => current.includes(l))) {
    throw new DomainError("LIMIT_LANGUAGES");
  }
}

export async function assertDishPhotos(db: Ctx["db"], orgId: string) {
  if (!(await limitsOf(db, orgId)).dishPhotos) throw new DomainError("LIMIT_DISH_PHOTOS");
}

// Returns the plan's history so the dashboard can lock longer ranges.
export async function assertHistory(db: Ctx["db"], orgId: string, days: number) {
  const { historyDays } = await limitsOf(db, orgId);
  if (days > historyDays) throw new DomainError("LIMIT_HISTORY");
  return historyDays;
}

// What guests may see of a restaurant under its organization's plan (data itself is never deleted).
export function publicView(limits: PlanLimits, restaurant: { defaultLocale: string; enabledLocales: string[] }) {
  const ordered = [restaurant.defaultLocale, ...restaurant.enabledLocales.filter((l) => l !== restaurant.defaultLocale)];
  return { locales: ordered.slice(0, limits.languages), dishPhotos: limits.dishPhotos, showBadge: !limits.removeBadge };
}

// --- Plan changes

export async function refreshOrganizationMenus(db: Ctx["db"], orgIds: string[]) {
  if (!orgIds.length) return;
  const rows = await db.select({ id: restaurants.id, slug: restaurants.slug }).from(restaurants).where(inArray(restaurants.organizationId, orgIds));
  for (const r of rows) revalidateRestaurant(r.id, r.slug); // the slug too: a suspended menu was cached under it
}

const grantInput = z.object({ orgId: z.string().min(1), plan: z.enum(["pro", "business"]).nullable(), until: z.date().nullable() });

// No access check of its own: the admin area (src/server/admin.ts) guards it. `plan` null ends the grant; `until` null: no end date.
export async function grantComplimentaryPlan(ctx: Ctx, orgId: string, plan: "pro" | "business" | null, until: Date | null) {
  if (!plan) until = null;
  ({ orgId, plan, until } = grantInput.parse({ orgId, plan, until }));
  await ctx.db
    .insert(subscriptions)
    .values({ organizationId: orgId, complimentaryPlan: plan, complimentaryEndsAt: until })
    .onConflictDoUpdate({ target: subscriptions.organizationId, set: { complimentaryPlan: plan, complimentaryEndsAt: until, updatedAt: new Date() } });
  await refreshOrganizationMenus(ctx.db, [orgId]);
}

// Emails every owner of an organization, each in their language, with a button to the Plan page.
export async function emailOwnersAboutPlan(
  db: Ctx["db"],
  orgId: string,
  kind: "trialReminder" | "paymentFailed",
  values: (locale: string) => Record<string, string> = () => ({}),
) {
  const owners = await db
    .select({ email: user.email, locale: user.locale, organization: organization.name })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(and(eq(member.organizationId, orgId), eq(member.role, "owner")));
  for (const owner of owners) {
    const locale = emailLocale(owner.locale);
    await sendEmail(kind, { to: owner.email, locale, url: appUrl(`/${locale}/dashboard/plan`), values: { organization: owner.organization, ...values(locale) } });
  }
}

// Once per organization, strictly, and only from Free (a past, canceled subscription does not count).
export async function startTrial(ctx: Ctx) {
  const { orgId } = await requireOwner(ctx);
  const { source, subscription } = await effectivePlanOf(ctx.db, orgId);
  if (source !== "free" || subscription?.trialEndsAt) throw new DomainError("TRIAL_UNAVAILABLE");
  const trialEndsAt = new Date(Date.now() + TRIAL.days * 86_400_000);
  // The `where` makes a second start (even a simultaneous one) update nothing.
  const started = await ctx.db
    .insert(subscriptions)
    .values({ organizationId: orgId, trialEndsAt })
    .onConflictDoUpdate({ target: subscriptions.organizationId, set: { trialEndsAt, updatedAt: new Date() }, setWhere: isNull(subscriptions.trialEndsAt) })
    .returning({ orgId: subscriptions.organizationId });
  if (!started.length) throw new DomainError("TRIAL_UNAVAILABLE");
  await refreshOrganizationMenus(ctx.db, [orgId]);
}

// Daily job: one trial reminder to every owner of an organization whose trial ends within the lead time.
// Catches up after a missed run, never after the end; skipped while a paid or complimentary plan applies.
export async function sendTrialReminders(ctx: Ctx, now = new Date()) {
  const due = await ctx.db
    .select()
    .from(subscriptions)
    .where(
      and(
        gt(subscriptions.trialEndsAt, now),
        lte(subscriptions.trialEndsAt, new Date(now.getTime() + TRIAL.reminderDaysBefore * 86_400_000)),
        isNull(subscriptions.trialReminderSentAt),
      ),
    );
  for (const sub of due) {
    if (resolveEffectivePlan(sub, now).source !== "trial") continue;
    // Recorded before sending, so a failure part-way or an overlapping run never sends it twice (a failed send is not retried).
    const claimed = await ctx.db
      .update(subscriptions)
      .set({ trialReminderSentAt: now })
      .where(and(eq(subscriptions.organizationId, sub.organizationId), isNull(subscriptions.trialReminderSentAt)))
      .returning({ orgId: subscriptions.organizationId });
    if (!claimed.length) continue;
    try {
      // shortcut: the date is shown in UTC (organizations have no time zone); use the restaurant's if a day off ever matters.
      await emailOwnersAboutPlan(ctx.db, sub.organizationId, "trialReminder", (locale) => ({
        date: new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(sub.trialEndsAt!),
      }));
    } catch (e) {
      // One failing organization must not hold back the others.
      console.error(`[trial reminder] ${sub.organizationId}`, e);
    }
  }
}

// Daily job: plans that ended on their own (trial or complimentary end date) recently.
// Public menus are cached until a write, so they are refreshed here (at most about a day late).
// The window spans a week so skipped runs are caught up; refreshing a menu twice is harmless.
export async function refreshExpiredPlans(ctx: Ctx, now = new Date()) {
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const rows = await ctx.db
    .select({ orgId: subscriptions.organizationId })
    .from(subscriptions)
    .where(
      or(
        and(gt(subscriptions.complimentaryEndsAt, since), lte(subscriptions.complimentaryEndsAt, now)),
        and(gt(subscriptions.trialEndsAt, since), lte(subscriptions.trialEndsAt, now)),
      ),
    );
  await refreshOrganizationMenus(
    ctx.db,
    rows.map((r) => r.orgId),
  );
}

// --- Plan page (owners)

export async function getPlanUsage(ctx: Ctx) {
  const { orgId } = await requireOwner(ctx);
  const { limits, subscription: sub, ...effective } = await effectivePlanOf(ctx.db, orgId);
  const billing = {
    trialEndsAt: sub?.trialEndsAt ?? null,
    canStartTrial: effective.source === "free" && !sub?.trialEndsAt,
    canCheckout: canCheckout(effective),
    hasBillingPortal: !!sub?.stripeCustomerId,
    cancelAtPeriodEnd: effective.source === "subscription" && sub!.cancelAtPeriodEnd,
    paymentFailing: effective.source === "subscription" && sub!.status === "past_due",
  };
  const owned = await ctx.db
    .select({ id: restaurants.id, name: restaurants.name, enabledLocales: restaurants.enabledLocales })
    .from(restaurants)
    .where(eq(restaurants.organizationId, orgId))
    .orderBy(restaurants.createdAt);
  const usage = {
    restaurants: { used: owned.length, limit: limits.restaurants },
    seats: { used: await countSeats(ctx.db, orgId), limit: limits.seats },
    perRestaurant: await Promise.all(
      owned.map(async (r) => ({
        id: r.id,
        name: r.name,
        menus: { used: await countMenus(ctx.db, r.id), limit: limits.menusPerRestaurant },
        dishes: { used: await countDishes(ctx.db, r.id), limit: limits.dishesPerRestaurant },
        languages: { used: r.enabledLocales.length, limit: limits.languages },
      })),
    ),
  };
  const counts = [usage.restaurants, usage.seats, ...usage.perRestaurant.flatMap((r) => [r.menus, r.dishes, r.languages])];
  return { ...effective, limits, ...billing, ...usage, overLimit: counts.some((c) => c.used > c.limit) };
}

