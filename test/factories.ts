import { randomUUID } from "node:crypto";
import { subscriptions, user } from "@/db/schema";
import type { PlanId } from "@/lib/plans";
import type { Ctx } from "@/server/context";
import { ensureOrganizationFor } from "@/server/organizations";

// Inserts a verified user the way Better Auth would, for service tests.
export async function createTestUser(ctx: Ctx, overrides: { name?: string; email?: string } = {}) {
  const id = randomUUID();
  const email = overrides.email ?? `${id}@example.test`;
  await ctx.db.insert(user).values({ id, name: overrides.name ?? "Test User", email, emailVerified: true });
  return { id, email };
}

// A user with their own organization, plus a Ctx acting as them in it.
// The organization is on Business (no plan limits in the way) unless a test is about plans.
export async function createTestOwner(ctx: Ctx, overrides: { name?: string; email?: string; plan?: PlanId } = {}) {
  const u = await createTestUser(ctx, overrides);
  const orgId = await ensureOrganizationFor(ctx, u.id);
  const plan = overrides.plan ?? "business";
  if (plan !== "free") await ctx.db.insert(subscriptions).values({ organizationId: orgId, complimentaryPlan: plan });
  return { ...u, orgId, ctx: actingAs(ctx, u.id, orgId) };
}

export function actingAs(ctx: Ctx, userId: string, orgId: string): Ctx {
  return { db: ctx.db, actor: { userId, orgId } };
}
