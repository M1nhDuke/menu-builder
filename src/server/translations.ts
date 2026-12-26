import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import {
  itemPrices,
  itemPriceTranslations,
  items,
  itemTranslations,
  locales,
  menuTranslations,
  organization,
  restaurants,
  sections,
  sectionTranslations,
} from "@/db/schema";
import { requireOwner } from "./access";
import { revalidateRestaurant } from "./cache";
import { ownedMenu, ownedRestaurant } from "./catalog";
import type { Ctx } from "./context";
import { DomainError } from "./errors";
import { assertLanguagesAllowed, limitsOf, publicView } from "./plans";

// Owner-only like the other restaurant settings (languages are plan-limited).
export async function setRestaurantLocales(ctx: Ctx, restaurantId: string, codes: string[]) {
  const { orgId } = await requireOwner(ctx);
  const { restaurantId: id, locale: defaultLocale } = await ownedRestaurant(ctx, restaurantId);
  const wanted = [...new Set([defaultLocale, ...z.array(z.string().max(20)).max(50).parse(codes)])];
  const [{ current }] = await ctx.db.select({ current: restaurants.enabledLocales }).from(restaurants).where(eq(restaurants.id, id));
  await assertLanguagesAllowed(ctx.db, orgId, current, wanted);
  const known = await ctx.db.select({ code: locales.code }).from(locales).where(inArray(locales.code, wanted));
  if (known.length !== wanted.length) throw new DomainError("INVALID_LOCALE");
  await ctx.db.update(restaurants).set({ enabledLocales: wanted }).where(eq(restaurants.id, id));
  revalidateRestaurant(id);
}

// Public: what the language switcher and Accept-Language negotiation choose from.
export async function getMenuLocales(ctx: Ctx, slug: string) {
  const [row] = await ctx.db
    .select({ id: restaurants.id, orgId: restaurants.organizationId, defaultLocale: restaurants.defaultLocale, enabledLocales: restaurants.enabledLocales })
    .from(restaurants)
    .innerJoin(organization, eq(organization.id, restaurants.organizationId))
    .where(and(eq(restaurants.slug, slug.toLowerCase()), isNull(organization.suspendedAt)));
  if (!row) return null;
  // Languages beyond the plan's limit are hidden from guests.
  return { id: row.id, defaultLocale: row.defaultLocale, locales: publicView(await limitsOf(ctx.db, row.orgId), row).locales };
}

// A blank name or label removes the translation, so guests see the default language again.
const text = (max: number) => z.string().trim().max(max).transform((t) => t || null);
// A description is stored with its name, so a description alone would be silently dropped.
const entityText = z
  .object({ id: z.uuid(), name: text(100), description: text(1000) })
  .refine((e) => e.name || !e.description, { message: "Translate the name too", path: ["name"] });
const translationInput = z.object({
  name: text(100),
  sections: z.array(entityText).max(500),
  items: z.array(entityText).max(2000),
  prices: z.array(z.object({ id: z.uuid(), label: text(50) })).max(5000),
});

// Saves one menu's translations into an enabled, non-default language.
export async function saveMenuTranslation(ctx: Ctx, menuId: string, locale: string, input: z.input<typeof translationInput>) {
  const { restaurantId } = await ownedMenu(ctx, menuId);
  const [restaurant] = await ctx.db
    .select({ defaultLocale: restaurants.defaultLocale, enabled: restaurants.enabledLocales })
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId));
  if (locale === restaurant.defaultLocale || !restaurant.enabled.includes(locale)) throw new DomainError("INVALID_LOCALE");
  const data = translationInput.parse(input);

  // Everything written must belong to this menu.
  const sectionIds = new Set((await ctx.db.select({ id: sections.id }).from(sections).where(eq(sections.menuId, menuId))).map((r) => r.id));
  const itemIds = new Set(
    sectionIds.size
      ? (await ctx.db.select({ id: items.id }).from(items).where(inArray(items.sectionId, [...sectionIds]))).map((r) => r.id)
      : [],
  );
  const priceIds = new Set(
    itemIds.size ? (await ctx.db.select({ id: itemPrices.id }).from(itemPrices).where(inArray(itemPrices.itemId, [...itemIds]))).map((r) => r.id) : [],
  );
  const foreign =
    data.sections.some((s) => !sectionIds.has(s.id)) || data.items.some((i) => !itemIds.has(i.id)) || data.prices.some((p) => !priceIds.has(p.id));
  if (foreign) throw new DomainError("NOT_FOUND");

  await ctx.db.transaction(async (tx) => {
    if (data.name) {
      await tx
        .insert(menuTranslations)
        .values({ menuId, locale, name: data.name })
        .onConflictDoUpdate({ target: [menuTranslations.menuId, menuTranslations.locale], set: { name: data.name } });
    } else {
      await tx.delete(menuTranslations).where(and(eq(menuTranslations.menuId, menuId), eq(menuTranslations.locale, locale)));
    }
    for (const { id, name, description } of data.sections) {
      if (name) {
        await tx
          .insert(sectionTranslations)
          .values({ sectionId: id, locale, name, description })
          .onConflictDoUpdate({ target: [sectionTranslations.sectionId, sectionTranslations.locale], set: { name, description } });
      } else {
        await tx.delete(sectionTranslations).where(and(eq(sectionTranslations.sectionId, id), eq(sectionTranslations.locale, locale)));
      }
    }
    for (const { id, name, description } of data.items) {
      if (name) {
        await tx
          .insert(itemTranslations)
          .values({ itemId: id, locale, name, description })
          .onConflictDoUpdate({ target: [itemTranslations.itemId, itemTranslations.locale], set: { name, description } });
      } else {
        await tx.delete(itemTranslations).where(and(eq(itemTranslations.itemId, id), eq(itemTranslations.locale, locale)));
      }
    }
    for (const { id, label } of data.prices) {
      if (label) {
        await tx
          .insert(itemPriceTranslations)
          .values({ priceId: id, locale, label })
          .onConflictDoUpdate({ target: [itemPriceTranslations.priceId, itemPriceTranslations.locale], set: { label } });
      } else {
        await tx.delete(itemPriceTranslations).where(and(eq(itemPriceTranslations.priceId, id), eq(itemPriceTranslations.locale, locale)));
      }
    }
  });
  revalidateRestaurant(restaurantId);
}
