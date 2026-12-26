import { randomInt } from "node:crypto";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { menus, organization, qrCodes, restaurants } from "@/db/schema";
import { hexColor } from "@/lib/color";
import { ownedRestaurant } from "./catalog";
import type { Ctx } from "./context";
import { DomainError } from "./errors";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
// 62^10 ≈ 8×10^17: not guessable by enumeration, short enough for a small QR.
const shortCode = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

const qrInput = z.object({
  label: z.string().trim().max(40).optional().transform((l) => l || null),
  menuId: z.uuid().optional().or(z.literal("").transform(() => undefined)),
  color: z.preprocess(
    (c) => c || undefined, // an empty form field means the default
    hexColor.default("#000000"),
  ),
});

export async function createQrCode(ctx: Ctx, input: { restaurantId: string } & z.input<typeof qrInput>) {
  const { restaurantId } = await ownedRestaurant(ctx, input.restaurantId);
  const { label, menuId, color } = qrInput.parse(input);
  if (menuId) {
    const [menu] = await ctx.db
      .select({ id: menus.id })
      .from(menus)
      .where(and(eq(menus.id, menuId), eq(menus.restaurantId, restaurantId)));
    if (!menu) throw new DomainError("NOT_FOUND");
  }
  const [row] = await ctx.db
    .insert(qrCodes)
    .values({ id: shortCode(), restaurantId, menuId, label, color })
    .returning({ id: qrCodes.id });
  return row.id;
}

export async function listQrCodes(ctx: Ctx, restaurantId: string) {
  const { restaurantId: id } = await ownedRestaurant(ctx, restaurantId);
  return ctx.db
    .select({ id: qrCodes.id, label: qrCodes.label, menuId: qrCodes.menuId, color: qrCodes.color })
    .from(qrCodes)
    .where(eq(qrCodes.restaurantId, id))
    .orderBy(asc(qrCodes.createdAt), asc(qrCodes.label));
}

export async function getQrCode(ctx: Ctx, code: string) {
  const [row] = await ctx.db
    .select({ id: qrCodes.id, restaurantId: qrCodes.restaurantId, label: qrCodes.label, color: qrCodes.color })
    .from(qrCodes)
    .where(eq(qrCodes.id, z.string().max(20).parse(code)));
  if (!row) throw new DomainError("NOT_FOUND");
  await ownedRestaurant(ctx, row.restaurantId);
  return row;
}

export async function deleteQrCode(ctx: Ctx, code: string) {
  await getQrCode(ctx, code);
  await ctx.db.delete(qrCodes).where(eq(qrCodes.id, code));
}

// Public: the current menu path for a printed code, or null. Looked up on every scan,
// so slug renames and menu changes never require reprinting.
export async function resolveQrCode(ctx: Ctx, code: string) {
  const [row] = await ctx.db
    .select({ slug: restaurants.slug, label: qrCodes.label, menuId: qrCodes.menuId })
    .from(qrCodes)
    .innerJoin(restaurants, eq(restaurants.id, qrCodes.restaurantId))
    .innerJoin(organization, eq(organization.id, restaurants.organizationId))
    .where(and(eq(qrCodes.id, code), isNull(organization.suspendedAt))); // suspended: same page as a deleted organization, and no scan
  if (!row) return null;
  const query = row.label ? `?${new URLSearchParams({ table: row.label })}` : "";
  return `/m/${row.slug}${query}${row.menuId ? `#menu-${row.menuId}` : ""}`;
}
