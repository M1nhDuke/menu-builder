import { and, asc, eq, inArray, max, sql } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import {
  itemPrices,
  itemPriceTranslations,
  items,
  itemTranslations,
  menus,
  menuTranslations,
  restaurants,
  sections,
  sectionTranslations,
} from "@/db/schema";
import { isCurrency } from "@/lib/money";
import { revalidateRestaurant } from "./cache";
import type { Ctx } from "./context";
import { DomainError } from "./errors";
import { requireMember } from "./team";

// --- Access: every lookup is scoped to the actor's organization; other orgs' rows are NOT_FOUND.

type Owned = { restaurantId: string; locale: string };

async function owned(ctx: Ctx, query: Promise<Owned[]>): Promise<Owned> {
  const [row] = await query;
  if (!row) throw new DomainError("NOT_FOUND");
  return row;
}

async function ownedRestaurant(ctx: Ctx, restaurantId: string) {
  const { orgId } = await requireMember(ctx);
  return owned(
    ctx,
    ctx.db
      .select({ restaurantId: restaurants.id, locale: restaurants.defaultLocale })
      .from(restaurants)
      .where(and(eq(restaurants.id, z.uuid().parse(restaurantId)), eq(restaurants.organizationId, orgId))),
  );
}

async function ownedMenu(ctx: Ctx, menuId: string) {
  const { orgId } = await requireMember(ctx);
  return owned(
    ctx,
    ctx.db
      .select({ restaurantId: restaurants.id, locale: restaurants.defaultLocale })
      .from(menus)
      .innerJoin(restaurants, eq(restaurants.id, menus.restaurantId))
      .where(and(eq(menus.id, z.uuid().parse(menuId)), eq(restaurants.organizationId, orgId))),
  );
}

async function ownedSection(ctx: Ctx, sectionId: string) {
  const { orgId } = await requireMember(ctx);
  return owned(
    ctx,
    ctx.db
      .select({ restaurantId: restaurants.id, locale: restaurants.defaultLocale })
      .from(sections)
      .innerJoin(menus, eq(menus.id, sections.menuId))
      .innerJoin(restaurants, eq(restaurants.id, menus.restaurantId))
      .where(and(eq(sections.id, z.uuid().parse(sectionId)), eq(restaurants.organizationId, orgId))),
  );
}

async function ownedItem(ctx: Ctx, itemId: string) {
  const { orgId } = await requireMember(ctx);
  return owned(
    ctx,
    ctx.db
      .select({ restaurantId: restaurants.id, locale: restaurants.defaultLocale })
      .from(items)
      .innerJoin(sections, eq(sections.id, items.sectionId))
      .innerJoin(menus, eq(menus.id, sections.menuId))
      .innerJoin(restaurants, eq(restaurants.id, menus.restaurantId))
      .where(and(eq(items.id, z.uuid().parse(itemId)), eq(restaurants.organizationId, orgId))),
  );
}

async function nextPosition(db: Ctx["db"], table: PgTable & { position: AnyPgColumn }, parent: AnyPgColumn, parentId: string) {
  const [row] = await db.select({ last: max(table.position) }).from(table).where(eq(parent, parentId));
  return Number(row?.last ?? -1) + 1;
}

// --- Restaurants

const restaurantInput = z.object({
  name: z.string().trim().min(1).max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/, "3-60 lowercase letters, digits or dashes"),
  currency: z.string().toUpperCase().refine(isCurrency, "ISO 4217 currency code"),
  defaultLocale: z.string().min(2),
});

// Unique-violation on the slug index becomes a friendly error.
async function withSlugCheck<T>(run: () => Promise<T>) {
  try {
    return await run();
  } catch (e) {
    const code = (e as { code?: string; cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code;
    if (code === "23505") throw new DomainError("SLUG_TAKEN");
    throw e;
  }
}

export async function createRestaurant(ctx: Ctx, input: z.input<typeof restaurantInput>) {
  const { orgId } = await requireMember(ctx);
  const data = restaurantInput.parse(input);
  const [row] = await withSlugCheck(() =>
    ctx.db.transaction((tx) => tx.insert(restaurants).values({ ...data, organizationId: orgId }).returning({ id: restaurants.id })),
  );
  revalidateRestaurant(row.id, data.slug);
  return row.id;
}

export async function updateRestaurant(ctx: Ctx, restaurantId: string, input: z.input<typeof restaurantInput>) {
  const { restaurantId: id } = await ownedRestaurant(ctx, restaurantId);
  const data = restaurantInput.parse(input);
  await withSlugCheck(() => ctx.db.transaction((tx) => tx.update(restaurants).set(data).where(eq(restaurants.id, id))));
  revalidateRestaurant(id, data.slug);
}

export async function listRestaurants(ctx: Ctx) {
  const { orgId } = await requireMember(ctx);
  return ctx.db
    .select({ id: restaurants.id, name: restaurants.name, slug: restaurants.slug })
    .from(restaurants)
    .where(eq(restaurants.organizationId, orgId))
    .orderBy(asc(restaurants.createdAt));
}

// --- Menus, sections, items (text written in the restaurant's default language for now)

const nameInput = z.string().trim().min(1).max(200);
const descriptionInput = z.string().trim().max(1000).optional().transform((d) => d || null);
const priceInput = z.number().int().nonnegative();

export async function createMenu(ctx: Ctx, input: { restaurantId: string; name: string }) {
  const { restaurantId, locale } = await ownedRestaurant(ctx, input.restaurantId);
  const name = nameInput.parse(input.name);
  const id = await ctx.db.transaction(async (tx) => {
    const [menu] = await tx
      .insert(menus)
      .values({ restaurantId, position: await nextPosition(tx, menus, menus.restaurantId, restaurantId) })
      .returning({ id: menus.id });
    await tx.insert(menuTranslations).values({ menuId: menu.id, locale, name });
    return menu.id;
  });
  revalidateRestaurant(restaurantId);
  return id;
}

export async function updateMenu(ctx: Ctx, menuId: string, input: { name: string }) {
  const { restaurantId, locale } = await ownedMenu(ctx, menuId);
  const name = nameInput.parse(input.name);
  await ctx.db
    .insert(menuTranslations)
    .values({ menuId, locale, name })
    .onConflictDoUpdate({ target: [menuTranslations.menuId, menuTranslations.locale], set: { name } });
  revalidateRestaurant(restaurantId);
}

export async function deleteMenu(ctx: Ctx, menuId: string) {
  const { restaurantId } = await ownedMenu(ctx, menuId);
  await ctx.db.delete(menus).where(eq(menus.id, menuId));
  revalidateRestaurant(restaurantId);
}

const sectionInput = z.object({ name: nameInput, description: descriptionInput });

export async function createSection(ctx: Ctx, input: { menuId: string; name: string; description?: string }) {
  const { restaurantId, locale } = await ownedMenu(ctx, input.menuId);
  const text = sectionInput.parse(input);
  const id = await ctx.db.transaction(async (tx) => {
    const [section] = await tx
      .insert(sections)
      .values({ menuId: input.menuId, position: await nextPosition(tx, sections, sections.menuId, input.menuId) })
      .returning({ id: sections.id });
    await tx.insert(sectionTranslations).values({ sectionId: section.id, locale, ...text });
    return section.id;
  });
  revalidateRestaurant(restaurantId);
  return id;
}

export async function updateSection(ctx: Ctx, sectionId: string, input: { name: string; description?: string }) {
  const { restaurantId, locale } = await ownedSection(ctx, sectionId);
  const text = sectionInput.parse(input);
  await ctx.db
    .insert(sectionTranslations)
    .values({ sectionId, locale, ...text })
    .onConflictDoUpdate({ target: [sectionTranslations.sectionId, sectionTranslations.locale], set: text });
  revalidateRestaurant(restaurantId);
}

export async function deleteSection(ctx: Ctx, sectionId: string) {
  const { restaurantId } = await ownedSection(ctx, sectionId);
  await ctx.db.delete(sections).where(eq(sections.id, sectionId));
  revalidateRestaurant(restaurantId);
}

const itemInput = z.object({ name: nameInput, description: descriptionInput, price: priceInput });

export async function createItem(ctx: Ctx, input: { sectionId: string; name: string; description?: string; price: number }) {
  const { restaurantId, locale } = await ownedSection(ctx, input.sectionId);
  const { price, ...text } = itemInput.parse(input);
  const id = await ctx.db.transaction(async (tx) => {
    const [item] = await tx
      .insert(items)
      .values({ sectionId: input.sectionId, position: await nextPosition(tx, items, items.sectionId, input.sectionId) })
      .returning({ id: items.id });
    await tx.insert(itemTranslations).values({ itemId: item.id, locale, ...text });
    await tx.insert(itemPrices).values({ itemId: item.id, position: 0, amount: price });
    return item.id;
  });
  revalidateRestaurant(restaurantId);
  return id;
}

// Tracer scope: one price per item (variants arrive with full item editing).
export async function updateItem(ctx: Ctx, itemId: string, input: { name: string; description?: string; price: number }) {
  const { restaurantId, locale } = await ownedItem(ctx, itemId);
  const { price, ...text } = itemInput.parse(input);
  await ctx.db.transaction(async (tx) => {
    await tx
      .insert(itemTranslations)
      .values({ itemId, locale, ...text })
      .onConflictDoUpdate({ target: [itemTranslations.itemId, itemTranslations.locale], set: text });
    await tx.update(itemPrices).set({ amount: price }).where(and(eq(itemPrices.itemId, itemId), eq(itemPrices.position, 0)));
  });
  revalidateRestaurant(restaurantId);
}

export async function deleteItem(ctx: Ctx, itemId: string) {
  const { restaurantId } = await ownedItem(ctx, itemId);
  await ctx.db.delete(items).where(eq(items.id, itemId));
  revalidateRestaurant(restaurantId);
}

// --- Reading the tree (editor and public page share one shape)

async function loadTree(db: Ctx["db"], restaurant: { id: string; defaultLocale: string }) {
  const locale = restaurant.defaultLocale;
  const menuRows = await db
    .select({ id: menus.id, name: menuTranslations.name })
    .from(menus)
    .leftJoin(menuTranslations, and(eq(menuTranslations.menuId, menus.id), eq(menuTranslations.locale, locale)))
    .where(eq(menus.restaurantId, restaurant.id))
    .orderBy(asc(menus.position));
  const menuIds = menuRows.map((m) => m.id);

  const sectionRows = menuIds.length
    ? await db
        .select({ id: sections.id, menuId: sections.menuId, name: sectionTranslations.name, description: sectionTranslations.description })
        .from(sections)
        .leftJoin(sectionTranslations, and(eq(sectionTranslations.sectionId, sections.id), eq(sectionTranslations.locale, locale)))
        .where(inArray(sections.menuId, menuIds))
        .orderBy(asc(sections.position))
    : [];
  const sectionIds = sectionRows.map((s) => s.id);

  const itemRows = sectionIds.length
    ? await db
        .select({ id: items.id, sectionId: items.sectionId, name: itemTranslations.name, description: itemTranslations.description })
        .from(items)
        .leftJoin(itemTranslations, and(eq(itemTranslations.itemId, items.id), eq(itemTranslations.locale, locale)))
        .where(inArray(items.sectionId, sectionIds))
        .orderBy(asc(items.position))
    : [];
  const itemIds = itemRows.map((i) => i.id);

  const priceRows = itemIds.length
    ? await db
        .select({ itemId: itemPrices.itemId, amount: itemPrices.amount, label: sql<string | null>`${itemPriceTranslations.label}` })
        .from(itemPrices)
        .leftJoin(itemPriceTranslations, and(eq(itemPriceTranslations.priceId, itemPrices.id), eq(itemPriceTranslations.locale, locale)))
        .where(inArray(itemPrices.itemId, itemIds))
        .orderBy(asc(itemPrices.position))
    : [];

  return menuRows.map((m) => ({
    id: m.id,
    name: m.name ?? "",
    sections: sectionRows
      .filter((s) => s.menuId === m.id)
      .map((s) => ({
        id: s.id,
        name: s.name ?? "",
        description: s.description ?? null,
        items: itemRows
          .filter((i) => i.sectionId === s.id)
          .map((i) => ({
            id: i.id,
            name: i.name ?? "",
            description: i.description ?? null,
            prices: priceRows.filter((p) => p.itemId === i.id).map(({ amount, label }) => ({ amount, label })),
          })),
      })),
  }));
}

export async function getRestaurantForEditor(ctx: Ctx, restaurantId: string) {
  const { restaurantId: id } = await ownedRestaurant(ctx, restaurantId);
  const [restaurant] = await ctx.db.select().from(restaurants).where(eq(restaurants.id, id));
  return { ...restaurant, menus: await loadTree(ctx.db, restaurant) };
}

// Public, unauthenticated read. Ids are stripped: guests only need what's shown.
export async function getPublicMenu(ctx: Ctx, slug: string) {
  const [restaurant] = await ctx.db.select().from(restaurants).where(eq(restaurants.slug, slug.toLowerCase()));
  if (!restaurant) return null;
  const tree = await loadTree(ctx.db, restaurant);
  return {
    id: restaurant.id,
    name: restaurant.name,
    currency: restaurant.currency,
    locale: restaurant.defaultLocale,
    menus: tree.map(({ name, sections }) => ({
      name,
      sections: sections.map(({ name, description, items }) => ({
        name,
        description,
        items: items.map(({ name, description, prices }) => ({ name, description, prices })),
      })),
    })),
  };
}
