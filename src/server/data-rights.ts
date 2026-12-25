import { and, eq, gt, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import {
  invitation,
  itemPrices,
  itemPriceTranslations,
  items,
  itemTranslations,
  member,
  menus,
  menuTranslations,
  organization,
  qrCodes,
  restaurants,
  scanDaily,
  sections,
  sectionTranslations,
  subscriptions,
  user,
} from "@/db/schema";
import { actorOf, requireOwner } from "./access";
import { revalidateRestaurant } from "./cache";
import type { Ctx } from "./context";
import { DomainError } from "./errors";
import { deleteFolder, publicUrl } from "./storage";
import { stripe } from "./stripe";

// --- Data export (owners): everything the organization entered, as rows per table, plus image URLs.

export async function exportOrganization(ctx: Ctx) {
  const { orgId } = await requireOwner(ctx);
  const db = ctx.db;
  const [org] = await db.select({ id: organization.id, name: organization.name, createdAt: organization.createdAt }).from(organization).where(eq(organization.id, orgId));
  const members = await db
    .select({ name: user.name, email: user.email, role: member.role, joinedAt: member.createdAt })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, orgId));
  const invitations = await db
    .select({ email: invitation.email, role: invitation.role, expiresAt: invitation.expiresAt })
    .from(invitation)
    .where(and(eq(invitation.organizationId, orgId), eq(invitation.status, "pending"), gt(invitation.expiresAt, new Date())));

  const rs = await db.select().from(restaurants).where(eq(restaurants.organizationId, orgId));
  const rIds = rs.map((r) => r.id);
  const ms = await db.select().from(menus).where(inArray(menus.restaurantId, rIds));
  const ss = await db.select().from(sections).where(inArray(sections.menuId, ms.map((m) => m.id)));
  const is = await db.select().from(items).where(inArray(items.sectionId, ss.map((s) => s.id)));
  const ps = await db.select().from(itemPrices).where(inArray(itemPrices.itemId, is.map((i) => i.id)));

  return {
    exportedAt: new Date(),
    organization: org,
    members,
    invitations,
    restaurants: rs.map((r) => ({ ...r, logoUrl: publicUrl(r.logoKey), coverUrl: publicUrl(r.coverKey) })),
    menus: ms,
    menuTranslations: await db.select().from(menuTranslations).where(inArray(menuTranslations.menuId, ms.map((m) => m.id))),
    sections: ss,
    sectionTranslations: await db.select().from(sectionTranslations).where(inArray(sectionTranslations.sectionId, ss.map((s) => s.id))),
    items: is.map((i) => ({ ...i, photoUrl: publicUrl(i.photoKey) })),
    itemTranslations: await db.select().from(itemTranslations).where(inArray(itemTranslations.itemId, is.map((i) => i.id))),
    itemPrices: ps,
    itemPriceTranslations: await db.select().from(itemPriceTranslations).where(inArray(itemPriceTranslations.priceId, ps.map((p) => p.id))),
    qrCodes: await db.select().from(qrCodes).where(inArray(qrCodes.restaurantId, rIds)),
    scanTotals: await db.select().from(scanDaily).where(inArray(scanDaily.restaurantId, rIds)),
  };
}

// --- Organization deletion and user deletion: immediate and permanent, confirmed by typing a name or email.

const confirmInput = z.object({ confirmation: z.string().max(320) });

// Cancels any live subscription at once (no refund), deletes every row, then every stored image.
async function eraseOrganization(db: Ctx["db"], orgId: string) {
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.organizationId, orgId));
  // Cancel first: if Stripe fails, nothing is deleted and billing never outlives the data.
  if (sub?.stripeSubscriptionId && sub.status !== "canceled" && sub.status !== "incomplete_expired") {
    await stripe().subscriptions.cancel(sub.stripeSubscriptionId);
  }
  const owned = await db.select({ id: restaurants.id, slug: restaurants.slug }).from(restaurants).where(eq(restaurants.organizationId, orgId));
  await db.delete(organization).where(eq(organization.id, orgId)); // cascades to restaurants, menus, QR codes, scans, team, subscription
  for (const r of owned) {
    revalidateRestaurant(r.id, r.slug);
    // shortcut: a failed storage delete is only logged and the images stay; add a retry job if logs ever show one.
    await deleteFolder(`r/${r.id}/`).catch((e) => console.error(`[deletion] images of restaurant ${r.id} not deleted:`, e));
  }
}

export async function deleteOrganization(ctx: Ctx, input: z.input<typeof confirmInput>) {
  const { orgId } = await requireOwner(ctx);
  const { confirmation } = confirmInput.parse(input);
  const [org] = await ctx.db.select({ name: organization.name }).from(organization).where(eq(organization.id, orgId));
  if (confirmation.trim() !== org.name.trim()) throw new DomainError("CONFIRMATION_MISMATCH");
  await eraseOrganization(ctx.db, orgId);
}

// Refused while the person is the last owner of an organization with other members; organizations they are alone in go with them.
export async function deleteUser(ctx: Ctx, input: z.input<typeof confirmInput>) {
  const { userId } = actorOf(ctx);
  const { confirmation } = confirmInput.parse(input);
  const [me] = await ctx.db.select({ email: user.email }).from(user).where(eq(user.id, userId));
  if (!me || confirmation.trim().toLowerCase() !== me.email.toLowerCase()) throw new DomainError("CONFIRMATION_MISMATCH");

  const alone: string[] = [];
  for (const m of await ctx.db.select({ orgId: member.organizationId, role: member.role }).from(member).where(eq(member.userId, userId))) {
    const others = await ctx.db.select({ role: member.role }).from(member).where(and(eq(member.organizationId, m.orgId), ne(member.userId, userId)));
    if (!others.length) alone.push(m.orgId);
    else if (m.role === "owner" && !others.some((o) => o.role === "owner")) throw new DomainError("LAST_OWNER");
  }
  for (const orgId of alone) await eraseOrganization(ctx.db, orgId);
  await ctx.db.delete(user).where(eq(user.id, userId)); // cascades to sessions, sign-in methods, memberships and invitations they sent
}
