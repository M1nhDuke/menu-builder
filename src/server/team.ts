import { randomUUID } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { invitation, member, organization, user } from "@/db/schema";
import { routing } from "@/i18n/routing";
import type { Ctx } from "./context";
import { sendEmail } from "./email";
import { DomainError } from "./errors";

export const ROLES = ["owner", "editor"] as const;
export type Role = (typeof ROLES)[number];
const INVITATION_DAYS = 7;

function actorOf(ctx: Ctx) {
  if (!ctx.actor) throw new DomainError("FORBIDDEN");
  return ctx.actor;
}

async function roleOf(ctx: Ctx, userId: string, orgId: string) {
  const [row] = await ctx.db
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.organizationId, orgId)));
  return row?.role as Role | undefined;
}

// Team and billing actions are owner-only; editors only manage menus.
export async function requireOwner(ctx: Ctx) {
  const actor = actorOf(ctx);
  if ((await roleOf(ctx, actor.userId, actor.orgId)) !== "owner") throw new DomainError("FORBIDDEN");
  return actor;
}

const inviteInput = z.object({
  email: z.email().transform((e) => e.toLowerCase()),
  role: z.enum(ROLES),
  locale: z.enum(routing.locales),
});

export async function inviteMember(ctx: Ctx, input: z.input<typeof inviteInput>) {
  const actor = await requireOwner(ctx);
  const { email, role, locale } = inviteInput.parse(input);

  const [existing] = await ctx.db
    .select({ id: member.id })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, actor.orgId), eq(user.email, email)));
  if (existing) throw new DomainError("ALREADY_MEMBER");

  const id = randomUUID();
  await ctx.db.insert(invitation).values({
    id,
    organizationId: actor.orgId,
    email,
    role,
    status: "pending",
    expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000),
    inviterId: actor.userId,
  });

  const [details] = await ctx.db
    .select({ inviter: user.name, organization: organization.name })
    .from(user)
    .innerJoin(organization, eq(organization.id, actor.orgId))
    .where(eq(user.id, actor.userId));
  const baseUrl = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  await sendEmail("invitation", { to: email, locale, url: `${baseUrl}/${locale}/invite/${id}`, values: details });
  return id;
}

export async function acceptInvitation(ctx: Ctx, invitationId: string) {
  const actor = actorOf(ctx);
  const id = z.uuid().parse(invitationId);
  return ctx.db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(invitation)
      .where(and(eq(invitation.id, id), eq(invitation.status, "pending"), gt(invitation.expiresAt, new Date())));
    if (!invite) throw new DomainError("INVITATION_INVALID");

    const [me] = await tx.select({ email: user.email }).from(user).where(eq(user.id, actor.userId));
    if (me?.email.toLowerCase() !== invite.email) throw new DomainError("EMAIL_MISMATCH");

    await tx.insert(member).values({
      id: randomUUID(),
      organizationId: invite.organizationId,
      userId: actor.userId,
      role: invite.role ?? "editor",
      createdAt: new Date(),
    });
    await tx.update(invitation).set({ status: "accepted" }).where(eq(invitation.id, id));
    return invite.organizationId;
  });
}

export async function listTeam(ctx: Ctx) {
  const actor = await requireOwner(ctx);
  const [members, invitations] = await Promise.all([
    ctx.db
      .select({ id: member.id, userId: user.id, name: user.name, email: user.email, role: member.role })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(member.organizationId, actor.orgId))
      .orderBy(member.createdAt),
    ctx.db
      .select({ id: invitation.id, email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt })
      .from(invitation)
      .where(and(eq(invitation.organizationId, actor.orgId), eq(invitation.status, "pending")))
      .orderBy(invitation.createdAt),
  ]);
  return { members, invitations };
}

// Loads a member of the actor's org, locking the org's owner rows so two concurrent
// demotions/removals can't both pass the last-owner check.
async function memberForOwnerAction(tx: Ctx["db"], orgId: string, memberId: string) {
  const owners = await tx
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.organizationId, orgId), eq(member.role, "owner")))
    .for("update");
  const [target] = await tx
    .select({ id: member.id, role: member.role })
    .from(member)
    .where(and(eq(member.id, memberId), eq(member.organizationId, orgId)));
  if (!target) throw new DomainError("NOT_FOUND");
  const isLastOwner = target.role === "owner" && owners.length === 1;
  return { target, isLastOwner };
}

const changeRoleInput = z.object({ memberId: z.string().min(1), role: z.enum(ROLES) });

export async function changeRole(ctx: Ctx, input: z.input<typeof changeRoleInput>) {
  const actor = await requireOwner(ctx);
  const { memberId, role } = changeRoleInput.parse(input);
  await ctx.db.transaction(async (tx) => {
    const { isLastOwner } = await memberForOwnerAction(tx, actor.orgId, memberId);
    if (isLastOwner && role !== "owner") throw new DomainError("LAST_OWNER");
    await tx.update(member).set({ role }).where(eq(member.id, memberId));
  });
}

export async function removeMember(ctx: Ctx, memberId: string) {
  const actor = await requireOwner(ctx);
  const id = z.string().min(1).parse(memberId);
  await ctx.db.transaction(async (tx) => {
    const { isLastOwner } = await memberForOwnerAction(tx, actor.orgId, id);
    if (isLastOwner) throw new DomainError("LAST_OWNER");
    await tx.delete(member).where(eq(member.id, id));
  });
}

// Any member (owner or editor) may manage the organization's menus.
export async function requireMember(ctx: Ctx) {
  const actor = actorOf(ctx);
  if (!(await roleOf(ctx, actor.userId, actor.orgId))) throw new DomainError("FORBIDDEN");
  return actor;
}
