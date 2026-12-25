import { and, count, eq, gt, inArray, lte, or } from "drizzle-orm";
import { invitation, items, member, menus, restaurants, sections, subscriptions } from "@/db/schema";
import { PLANS, type PlanId, type PlanLimits } from "@/lib/plans";
import { requireOwner } from "./access";
import { revalidateRestaurant } from "./cache";
import type { Ctx } from "./context";
import { DomainError } from "./errors";

// --- Effective plan: complimentary > trial > paid subscription in good standing > Free.

type SubscriptionState = {
  plan: "pro" | "business" | null;
  status: string | null;
  trialEndsAt: Date | null;
  compPlan: "pro" | "business" | null;
  compEndsAt: Date | null;
};
export type EffectivePlan = { plan: PlanId; source: "free" | "complimentary" | "trial" | "subscription"; until?: Date | null };

// past_due keeps the plan while the payment provider retries; canceled/unpaid end it.
const GOOD_STANDING = new Set(["active", "trialing", "past_due"]);

export function resolveEffectivePlan(sub: SubscriptionState | null, now = new Date()): EffectivePlan {
  if (sub?.compPlan && (!sub.compEndsAt || sub.compEndsAt > now)) return { plan: sub.compPlan, source: "complimentary", until: sub.compEndsAt };
  if (sub?.trialEndsAt && sub.trialEndsAt > now) return { plan: "pro", source: "trial", until: sub.trialEndsAt };
  if (sub?.plan && sub.status && GOOD_STANDING.has(sub.status)) return { plan: sub.plan, source: "subscription" };
  return { plan: "free", source: "free" };
}

export async function effectivePlanOf(db: Ctx["db"], orgId: string) {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, orgId));
  const effective = resolveEffectivePlan(sub ?? null);
  return { ...effective, limits: PLANS[effective.plan] };
}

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

export async function assertFeature(db: Ctx["db"], orgId: string, feature: "dishPhotos") {
  if (!(await limitsOf(db, orgId))[feature]) throw new DomainError("LIMIT_DISH_PHOTOS");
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

async function refreshOrganizationMenus(db: Ctx["db"], orgIds: string[]) {
  if (!orgIds.length) return;
  const rows = await db.select({ id: restaurants.id }).from(restaurants).where(inArray(restaurants.organizationId, orgIds));
  for (const r of rows) revalidateRestaurant(r.id);
}

// System operation (no actor): the admin area (later ticket) and `pnpm plan:grant` call it.
export async function grantComplimentaryPlan(ctx: Ctx, orgId: string, plan: "pro" | "business", until: Date | null) {
  await ctx.db
    .insert(subscriptions)
    .values({ organizationId: orgId, compPlan: plan, compEndsAt: until })
    .onConflictDoUpdate({ target: subscriptions.organizationId, set: { compPlan: plan, compEndsAt: until, updatedAt: new Date() } });
  await refreshOrganizationMenus(ctx.db, [orgId]);
}

export async function endComplimentaryPlan(ctx: Ctx, orgId: string) {
  await ctx.db.update(subscriptions).set({ compPlan: null, compEndsAt: null, updatedAt: new Date() }).where(eq(subscriptions.organizationId, orgId));
  await refreshOrganizationMenus(ctx.db, [orgId]);
}

// Daily job: plans that ended on their own (trial or complimentary end date) since the last run.
// Public menus are cached until a write, so they are refreshed here (at most about a day late).
export async function refreshExpiredPlans(ctx: Ctx, now = new Date()) {
  const since = new Date(now.getTime() - 26 * 3_600_000); // daily run plus slack
  const rows = await ctx.db
    .select({ orgId: subscriptions.organizationId })
    .from(subscriptions)
    .where(
      or(
        and(gt(subscriptions.compEndsAt, since), lte(subscriptions.compEndsAt, now)),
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
  const { limits, ...effective } = await effectivePlanOf(ctx.db, orgId);
  const owned = await ctx.db
    .select({ id: restaurants.id, name: restaurants.name, enabledLocales: restaurants.enabledLocales })
    .from(restaurants)
    .where(eq(restaurants.organizationId, orgId))
    .orderBy(restaurants.createdAt);
  return {
    ...effective,
    limits,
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
}

