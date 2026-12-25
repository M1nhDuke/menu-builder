import { and, eq } from "drizzle-orm";
import { member } from "@/db/schema";
import type { Ctx } from "./context";
import { DomainError } from "./errors";

export const ROLES = ["owner", "editor"] as const;
export type Role = (typeof ROLES)[number];

export function actorOf(ctx: Ctx) {
  if (!ctx.actor) throw new DomainError("FORBIDDEN");
  return ctx.actor;
}

export async function roleOf(ctx: Ctx, userId: string, orgId: string) {
  const [row] = await ctx.db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.organizationId, orgId)));
  return row?.role as Role | undefined;
}

// Team, billing and restaurant settings are owner-only.
export async function requireOwner(ctx: Ctx) {
  const actor = actorOf(ctx);
  if ((await roleOf(ctx, actor.userId, actor.orgId)) !== "owner") throw new DomainError("FORBIDDEN");
  return actor;
}

// Any member (owner or editor) may manage the organization's menus.
export async function requireMember(ctx: Ctx) {
  const actor = actorOf(ctx);
  if (!(await roleOf(ctx, actor.userId, actor.orgId))) throw new DomainError("FORBIDDEN");
  return actor;
}
