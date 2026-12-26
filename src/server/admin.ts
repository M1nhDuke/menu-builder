import { and, asc, desc, eq, exists, ilike, inArray, isNotNull, max, or } from "drizzle-orm";
import { z } from "zod";
import { adminActions, member, organization, restaurants, session, subscriptions, user } from "@/db/schema";
import { actorOf } from "./access";
import type { Ctx } from "./context";
import { DomainError } from "./errors";
import { grantComplimentaryPlan, inGoodStanding, refreshOrganizationMenus, resolveEffectivePlan } from "./plans";

// Every admin service opens with this (docs/adr/0007). Adapters turn the refusal into a 404.
export async function requirePlatformAdmin(ctx: Ctx) {
  const actor = actorOf(ctx);
  const [row] = await ctx.db.select({ platformAdmin: user.platformAdmin }).from(user).where(eq(user.id, actor.userId));
  if (!row?.platformAdmin) throw new DomainError("FORBIDDEN");
  return actor;
}

const searchInput = z.string().trim().max(200);
const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

// Organizations matching a name, member name or member email; newest first when the query is empty.
export async function searchOrganizations(ctx: Ctx, query: string) {
  await requirePlatformAdmin(ctx);
  const q = searchInput.parse(query);
  const pattern = like(q);
  const memberMatches = ctx.db
    .select({ id: member.id })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, organization.id), or(ilike(user.name, pattern), ilike(user.email, pattern))));
  const orgs = await ctx.db
    .select({ id: organization.id, name: organization.name, createdAt: organization.createdAt, suspendedAt: organization.suspendedAt })
    .from(organization)
    .where(q ? or(ilike(organization.name, pattern), exists(memberMatches)) : undefined)
    .orderBy(desc(organization.createdAt))
    .limit(50); // shortcut: first 50 matches, no paging; add paging when a precise search still returns more
  if (!orgs.length) return [];
  const ids = orgs.map((o) => o.id);
  const [subs, owners, activity] = await Promise.all([
    ctx.db.select().from(subscriptions).where(inArray(subscriptions.organizationId, ids)),
    ctx.db
      .select({ orgId: member.organizationId, email: user.email })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(and(inArray(member.organizationId, ids), eq(member.role, "owner"))),
    lastActivityOf(ctx.db, ids),
  ]);
  return orgs.map((o) => ({
    ...o,
    effective: resolveEffectivePlan(subs.find((s) => s.organizationId === o.id) ?? null),
    owners: owners.filter((r) => r.orgId === o.id).map((r) => r.email),
    lastActivity: activity.get(o.id) ?? null,
  }));
}

// shortcut: a session's updatedAt moves about once a day and sessions are deleted at sign-out, so this is approximate; store a last-seen time if support needs it exact.
async function lastActivityOf(db: Ctx["db"], orgIds: string[]) {
  const rows = await db
    .select({ orgId: member.organizationId, at: max(session.updatedAt) })
    .from(member)
    .innerJoin(session, eq(session.userId, member.userId))
    .where(inArray(member.organizationId, orgIds))
    .groupBy(member.organizationId);
  return new Map(rows.map((r) => [r.orgId, r.at]));
}

const orgIdInput = z.string().min(1).max(100);

export async function getOrganizationForAdmin(ctx: Ctx, organizationId: string) {
  await requirePlatformAdmin(ctx);
  const id = orgIdInput.parse(organizationId);
  const [org] = await ctx.db.select().from(organization).where(eq(organization.id, id));
  if (!org) throw new DomainError("NOT_FOUND");
  const [members, restaurantRows, [sub], actions, activity] = await Promise.all([
    ctx.db
      .select({ name: user.name, email: user.email, role: member.role })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(member.organizationId, id))
      .orderBy(asc(member.createdAt)),
    ctx.db.select({ id: restaurants.id, name: restaurants.name, slug: restaurants.slug }).from(restaurants).where(eq(restaurants.organizationId, id)).orderBy(asc(restaurants.name)),
    ctx.db.select().from(subscriptions).where(eq(subscriptions.organizationId, id)),
    ctx.db
      .select({ kind: adminActions.kind, detail: adminActions.detail, note: adminActions.note, createdAt: adminActions.createdAt, admin: user.email })
      .from(adminActions)
      .leftJoin(user, eq(user.id, adminActions.adminId))
      .where(eq(adminActions.organizationId, id))
      .orderBy(desc(adminActions.createdAt)),
    lastActivityOf(ctx.db, [id]),
  ]);
  const stripeDashboard = `https://dashboard.stripe.com/${process.env.STRIPE_SECRET_KEY?.startsWith("sk_test") ? "test/" : ""}customers/`;
  return {
    id,
    name: org.name,
    createdAt: org.createdAt,
    suspendedAt: org.suspendedAt,
    lastActivity: activity.get(id) ?? null,
    members,
    restaurants: restaurantRows,
    effective: resolveEffectivePlan(sub ?? null),
    subscription: sub ?? null,
    // Granting or suspending doesn't stop Stripe: the admin page warns while this is true.
    paying: Boolean(sub?.plan && inGoodStanding(sub.status)),
    stripeCustomerUrl: sub?.stripeCustomerId ? stripeDashboard + sub.stripeCustomerId : null,
    actions,
  };
}

const note = z.string().trim().min(1).max(1000);
// A picked day counts up to its end (UTC), and must not be over already.
const day = z.iso
  .date()
  .transform((d) => new Date(`${d}T23:59:59.999Z`))
  .refine((d) => d > new Date());

const complimentaryInput = z.object({
  organizationId: orgIdInput,
  plan: z.enum(["pro", "business", "none"]),
  until: z.union([z.literal("").transform(() => null), day]).nullish(),
  note,
});

// Grants, changes or ("none") ends a complimentary plan.
export async function setComplimentaryPlan(ctx: Ctx, input: z.input<typeof complimentaryInput>) {
  const admin = await requirePlatformAdmin(ctx);
  const { organizationId, plan, until, note } = complimentaryInput.parse(input);
  await ctx.db.transaction(async (tx) => {
    await existingOrganization(tx, organizationId);
    await grantComplimentaryPlan({ ...ctx, db: tx }, organizationId, plan === "none" ? null : plan, until ?? null);
    const detail = plan === "none" ? "none" : `${plan}${until ? ` until ${until.toISOString().slice(0, 10)}` : ""}`;
    await record(tx, { organizationId, adminId: admin.userId, kind: "complimentary", detail, note });
  });
  await refreshOrganizationMenus(ctx.db, [organizationId]); // again after commit: grantComplimentaryPlan's own refresh ran inside the transaction
}

const trialInput = z.object({ organizationId: orgIdInput, until: day, note });

// A trial extension: a new end date, also for a trial that already ended; a new reminder goes out before it.
export async function extendTrial(ctx: Ctx, input: z.input<typeof trialInput>) {
  const admin = await requirePlatformAdmin(ctx);
  const { organizationId, until, note } = trialInput.parse(input);
  await ctx.db.transaction(async (tx) => {
    await existingOrganization(tx, organizationId);
    const [updated] = await tx
      .update(subscriptions)
      .set({ trialEndsAt: until, trialReminderSentAt: null, updatedAt: new Date() })
      .where(and(eq(subscriptions.organizationId, organizationId), isNotNull(subscriptions.trialEndsAt)))
      .returning({ id: subscriptions.organizationId });
    if (!updated) throw new DomainError("NO_TRIAL");
    await record(tx, { organizationId, adminId: admin.userId, kind: "trial", detail: `until ${until.toISOString().slice(0, 10)}`, note });
  });
  await refreshOrganizationMenus(ctx.db, [organizationId]); // after commit, or a guest could re-cache the old menu
}

const suspendInput = z.object({ organizationId: orgIdInput, suspended: z.boolean(), note });

// Suspension takes every public menu of the organization offline; lifting it brings them back.
export async function setSuspended(ctx: Ctx, input: z.input<typeof suspendInput>) {
  const admin = await requirePlatformAdmin(ctx);
  const { organizationId, suspended, note } = suspendInput.parse(input);
  await ctx.db.transaction(async (tx) => {
    await existingOrganization(tx, organizationId);
    await tx.update(organization).set({ suspendedAt: suspended ? new Date() : null }).where(eq(organization.id, organizationId));
    await record(tx, { organizationId, adminId: admin.userId, kind: suspended ? "suspend" : "unsuspend", note });
  });
  await refreshOrganizationMenus(ctx.db, [organizationId]); // after commit, or a guest could re-cache the old menu
}

// The app's clock, not the transaction's: several actions in one transaction still sort in order.
function record(db: Ctx["db"], action: typeof adminActions.$inferInsert) {
  return db.insert(adminActions).values({ ...action, createdAt: new Date() });
}

async function existingOrganization(db: Ctx["db"], id: string) {
  const [row] = await db.select({ id: organization.id }).from(organization).where(eq(organization.id, id));
  if (!row) throw new DomainError("NOT_FOUND");
}
