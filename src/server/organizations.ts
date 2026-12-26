import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { member, organization, user } from "@/db/schema";
import type { Ctx } from "./context";

const userIdInput = z.string().min(1);

// Every user owns an organization so they can start immediately. Called at signup
// and again on each sign-in, so a failed signup hook heals instead of locking the user out.
export async function ensureOrganizationFor(ctx: Ctx, userId: string): Promise<string> {
  const id = userIdInput.parse(userId);
  return ctx.db.transaction(async (tx) => {
    const [existing] = await listOrganizationsOf({ ...ctx, db: tx }, id);
    if (existing) return existing.id;

    const [owner] = await tx.select({ name: user.name }).from(user).where(eq(user.id, id));
    if (!owner) throw new Error(`User ${id} not found`);

    const organizationId = randomUUID();
    const now = new Date();
    // Org slugs are never shown (restaurants have their own), so the id keeps them unique.
    await tx.insert(organization).values({ id: organizationId, name: owner.name, slug: organizationId, createdAt: now });
    await tx.insert(member).values({ id: randomUUID(), organizationId, userId: id, role: "owner", createdAt: now });
    return organizationId;
  });
}

export async function listOrganizationsOf(ctx: Ctx, userId: string) {
  return ctx.db
    .select({ id: organization.id, name: organization.name, role: member.role, suspendedAt: organization.suspendedAt })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .where(eq(member.userId, userIdInput.parse(userId)))
    .orderBy(asc(member.createdAt));
}
