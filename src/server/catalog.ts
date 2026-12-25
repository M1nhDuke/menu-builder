import { and, asc, eq, inArray, isNotNull, max, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import {
  itemPrices,
  itemPriceTranslations,
  items,
  itemTranslations,
  locales,
  menus,
  menuTranslations,
  restaurants,
  sections,
  sectionTranslations,
} from "@/db/schema";
import { ALLERGENS, DIETARY_TAGS, ITEM_STATUSES, type Allergen, type DietaryTag } from "@/lib/dietary";
import { isCurrency, parsePrice } from "@/lib/money";
import { requireMember, requireOwner } from "./access";
import { revalidateRestaurant } from "./cache";
import { deleteObjects, publicUrl } from "./storage";
import type { Ctx } from "./context";
import { DomainError } from "./errors";

// --- Access: every lookup is scoped to the actor's organization; other orgs' rows are NOT_FOUND.

const ownedFields = { restaurantId: restaurants.id, locale: restaurants.defaultLocale, currency: restaurants.currency };
type Owned = { restaurantId: string; locale: string; currency: string };

async function firstOrNotFound(query: Promise<Owned[]>): Promise<Owned> {
  const [row] = await query;
  if (!row) throw new DomainError("NOT_FOUND");
  return row;
}

// Also used by modules that hang off a restaurant (QR codes, branding).
export async function ownedRestaurant(ctx: Ctx, restaurantId: string) {
  const { orgId } = await requireMember(ctx);
  return firstOrNotFound(
    ctx.db
      .select(ownedFields)
      .from(restaurants)
      .where(and(eq(restaurants.id, z.uuid().parse(restaurantId)), eq(restaurants.organizationId, orgId))),
  );
}

async function ownedMenu(ctx: Ctx, menuId: string) {
  const { orgId } = await requireMember(ctx);
  return firstOrNotFound(
    ctx.db
      .select(ownedFields)
      .from(menus)
      .innerJoin(restaurants, eq(restaurants.id, menus.restaurantId))
      .where(and(eq(menus.id, z.uuid().parse(menuId)), eq(restaurants.organizationId, orgId))),
  );
}

async function ownedSection(ctx: Ctx, sectionId: string) {
  const { orgId } = await requireMember(ctx);
  return firstOrNotFound(
    ctx.db
      .select(ownedFields)
      .from(sections)
      .innerJoin(menus, eq(menus.id, sections.menuId))
      .innerJoin(restaurants, eq(restaurants.id, menus.restaurantId))
      .where(and(eq(sections.id, z.uuid().parse(sectionId)), eq(restaurants.organizationId, orgId))),
  );
}

export async function ownedItem(ctx: Ctx, itemId: string) {
  const { orgId } = await requireMember(ctx);
  return firstOrNotFound(
    ctx.db
      .select(ownedFields)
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

// --- Restaurants (owner-only: the count is plan-limited and the slug is the public URL)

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

async function parseRestaurant(ctx: Ctx, input: z.input<typeof restaurantInput>) {
  const data = restaurantInput.parse(input);
  const [known] = await ctx.db.select({ code: locales.code }).from(locales).where(eq(locales.code, data.defaultLocale));
  if (!known) throw new DomainError("INVALID_LOCALE");
  return data;
}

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
  const { orgId } = await requireOwner(ctx);
  const data = await parseRestaurant(ctx, input);
  const [row] = await withSlugCheck(() =>
    ctx.db.transaction((tx) => tx.insert(restaurants).values({ ...data, organizationId: orgId }).returning({ id: restaurants.id })),
  );
  revalidateRestaurant(row.id, data.slug);
  return row.id;
}

export async function updateRestaurant(ctx: Ctx, restaurantId: string, input: z.input<typeof restaurantInput>) {
  await requireOwner(ctx);
  const { restaurantId: id } = await ownedRestaurant(ctx, restaurantId);
  const data = await parseRestaurant(ctx, input);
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
// Typed by the owner ("12.50"), stored in minor units of the restaurant's currency.
function parseItemPrice(text: string, currency: string) {
  const amount = parsePrice(z.string().parse(text), currency);
  if (amount === null) throw new DomainError("INVALID_PRICE");
  return amount;
}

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

// Dish photos under a menu, section or item, collected before the cascade removes their rows.
function photoKeysWhere(db: Ctx["db"], where: SQL) {
  return db
    .select({ key: items.photoKey })
    .from(items)
    .innerJoin(sections, eq(sections.id, items.sectionId))
    .where(and(where, isNotNull(items.photoKey)))
    .then((rows) => rows.map((r) => r.key));
}

export async function deleteMenu(ctx: Ctx, menuId: string) {
  const { restaurantId } = await ownedMenu(ctx, menuId);
  const photos = await photoKeysWhere(ctx.db, eq(sections.menuId, menuId));
  await ctx.db.delete(menus).where(eq(menus.id, menuId));
  await deleteObjects(photos);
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

export async function deleteSection(ctx: Ctx, sectionId: string) {
  const { restaurantId } = await ownedSection(ctx, sectionId);
  const photos = await photoKeysWhere(ctx.db, eq(sections.id, sectionId));
  await ctx.db.delete(sections).where(eq(sections.id, sectionId));
  await deleteObjects(photos);
  revalidateRestaurant(restaurantId);
}

const itemInput = z.object({
  name: nameInput,
  description: descriptionInput,
  // Left out = unchanged on update (column defaults on create).
  status: z.enum(ITEM_STATUSES).optional(),
  allergens: z.array(z.enum(ALLERGENS)).optional().transform((a) => a && [...new Set(a)]),
  dietary: z.array(z.enum(DIETARY_TAGS)).optional().transform((d) => d && [...new Set(d)]),
  prices: z
    .array(z.object({ price: z.string(), label: z.string().trim().max(50).optional().transform((l) => l || null) }))
    .min(1)
    .max(10),
});
type ItemInput = z.input<typeof itemInput>;

// Sets the item's prices in the given order. Rows are updated in place by position, so
// labels in other languages survive; only this locale's labels are written.
async function writePrices(tx: Ctx["db"], itemId: string, locale: string, currency: string, prices: z.output<typeof itemInput>["prices"]) {
  const existing = await tx.select({ id: itemPrices.id }).from(itemPrices).where(eq(itemPrices.itemId, itemId)).orderBy(asc(itemPrices.position));
  for (const [position, { price, label }] of prices.entries()) {
    const amount = parseItemPrice(price, currency);
    let id = existing[position]?.id;
    if (id) await tx.update(itemPrices).set({ position, amount }).where(eq(itemPrices.id, id));
    else [{ id }] = await tx.insert(itemPrices).values({ itemId, position, amount }).returning({ id: itemPrices.id });
    if (label) {
      await tx
        .insert(itemPriceTranslations)
        .values({ priceId: id, locale, label })
        .onConflictDoUpdate({ target: [itemPriceTranslations.priceId, itemPriceTranslations.locale], set: { label } });
    } else {
      await tx.delete(itemPriceTranslations).where(and(eq(itemPriceTranslations.priceId, id), eq(itemPriceTranslations.locale, locale)));
    }
  }
  const extra = existing.slice(prices.length).map((r) => r.id);
  if (extra.length) await tx.delete(itemPrices).where(inArray(itemPrices.id, extra));
}

export async function createItem(ctx: Ctx, input: { sectionId: string } & ItemInput) {
  const { restaurantId, locale, currency } = await ownedSection(ctx, input.sectionId);
  const { name, description, prices, ...details } = itemInput.parse(input);
  const id = await ctx.db.transaction(async (tx) => {
    const [item] = await tx
      .insert(items)
      .values({ sectionId: input.sectionId, position: await nextPosition(tx, items, items.sectionId, input.sectionId), ...details })
      .returning({ id: items.id });
    await tx.insert(itemTranslations).values({ itemId: item.id, locale, name, description });
    await writePrices(tx, item.id, locale, currency, prices);
    return item.id;
  });
  revalidateRestaurant(restaurantId);
  return id;
}

export async function updateItem(ctx: Ctx, itemId: string, input: ItemInput) {
  const { restaurantId, locale, currency } = await ownedItem(ctx, itemId);
  const { name, description, prices, ...details } = itemInput.parse(input);
  await ctx.db.transaction(async (tx) => {
    if (Object.values(details).some((v) => v !== undefined)) await tx.update(items).set(details).where(eq(items.id, itemId));
    await tx
      .insert(itemTranslations)
      .values({ itemId, locale, name, description })
      .onConflictDoUpdate({ target: [itemTranslations.itemId, itemTranslations.locale], set: { name, description } });
    await writePrices(tx, itemId, locale, currency, prices);
  });
  revalidateRestaurant(restaurantId);
}

export async function deleteItem(ctx: Ctx, itemId: string) {
  const { restaurantId } = await ownedItem(ctx, itemId);
  const photos = await photoKeysWhere(ctx.db, eq(items.id, itemId));
  await ctx.db.delete(items).where(eq(items.id, itemId));
  await deleteObjects(photos);
  revalidateRestaurant(restaurantId);
}

// --- Reordering (drag and drop): the new order must list exactly the parent's current children,
// so nothing can be moved across parents or organizations this way.

const reorderInput = z.object({ ids: z.array(z.uuid()).min(1).max(500) });

async function reorder(
  db: Ctx["db"],
  table: PgTable & { id: AnyPgColumn; position: AnyPgColumn },
  parent: AnyPgColumn,
  parentId: string,
  input: { ids: string[] },
) {
  const { ids } = reorderInput.parse(input);
  await db.transaction(async (tx) => {
    const current = await tx.select({ id: table.id }).from(table).where(eq(parent, parentId)).for("update");
    const known = new Set(current.map((r) => r.id as string));
    if (new Set(ids).size !== ids.length || ids.length !== known.size || !ids.every((id) => known.has(id))) {
      throw new DomainError("INVALID_ORDER");
    }
    for (const [position, id] of ids.entries()) await tx.update(table).set({ position }).where(eq(table.id, id));
  });
}

export async function reorderMenus(ctx: Ctx, input: { restaurantId: string; ids: string[] }) {
  const { restaurantId } = await ownedRestaurant(ctx, input.restaurantId);
  await reorder(ctx.db, menus, menus.restaurantId, restaurantId, input);
  revalidateRestaurant(restaurantId);
}

export async function reorderSections(ctx: Ctx, input: { menuId: string; ids: string[] }) {
  const { restaurantId } = await ownedMenu(ctx, input.menuId);
  await reorder(ctx.db, sections, sections.menuId, input.menuId, input);
  revalidateRestaurant(restaurantId);
}

export async function reorderItems(ctx: Ctx, input: { sectionId: string; ids: string[] }) {
  const { restaurantId } = await ownedSection(ctx, input.sectionId);
  await reorder(ctx.db, items, items.sectionId, input.sectionId, input);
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
        .select({
          id: items.id,
          sectionId: items.sectionId,
          status: items.status,
          photoKey: items.photoKey,
          allergens: items.allergens,
          dietary: items.dietary,
          name: itemTranslations.name,
          description: itemTranslations.description,
        })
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
            status: i.status,
            photoUrl: publicUrl(i.photoKey),
            allergens: i.allergens as Allergen[],
            dietary: i.dietary as DietaryTag[],
            prices: priceRows.filter((p) => p.itemId === i.id).map(({ amount, label }) => ({ amount, label })),
          })),
      })),
  }));
}

export async function getRestaurantForEditor(ctx: Ctx, restaurantId: string) {
  const { restaurantId: id } = await ownedRestaurant(ctx, restaurantId);
  const [restaurant] = await ctx.db.select().from(restaurants).where(eq(restaurants.id, id));
  return {
    ...restaurant,
    logoUrl: publicUrl(restaurant.logoKey),
    coverUrl: publicUrl(restaurant.coverKey),
    menus: await loadTree(ctx.db, restaurant),
  };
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
    logoUrl: publicUrl(restaurant.logoKey),
    coverUrl: publicUrl(restaurant.coverKey),
    accentColor: restaurant.accentColor,
    contact: {
      phone: restaurant.phone,
      email: restaurant.email,
      address: restaurant.address,
      website: restaurant.website,
      hours: restaurant.hours,
    },
    // Menu ids are public: a QR code can open a specific menu (#menu-<id>).
    menus: tree.map(({ id, name, sections }) => ({
      id,
      name,
      sections: sections
        .filter((s) => s.items.some((i) => i.status !== "hidden"))
        .map(({ name, description, items }) => ({
        name,
        description,
        items: items
          .filter((i) => i.status !== "hidden")
          .map(({ name, description, status, allergens, dietary, prices, photoUrl }) => ({
            name,
            description,
            photoUrl,
            soldOut: status === "sold_out",
            allergens,
            dietary,
            prices,
          })),
      })),
    })),
  };
}
