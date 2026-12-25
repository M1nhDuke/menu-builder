"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { toActionResult } from "@/server/action-result";
import * as catalog from "@/server/catalog";
import type { Ctx } from "@/server/context";
import { requireSession } from "@/server/session";

// Thin adapters: session → Ctx, FormData → service input, errors → codes the UI translates.

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

function restaurantFields(form: FormData) {
  return {
    name: text(form, "name"),
    slug: text(form, "slug"),
    currency: text(form, "currency"),
    defaultLocale: text(form, "defaultLocale"),
    timeZone: text(form, "timeZone") || undefined,
  };
}

const all = (form: FormData, key: string) => form.getAll(key).map(String);

// Price rows arrive as parallel priceAmount/priceLabel fields; empty rows are dropped.
// Codes are cast here and validated by the catalog service's schema.
function itemFields(form: FormData) {
  const labels = all(form, "priceLabel");
  return {
    name: text(form, "name"),
    description: text(form, "description"),
    status: text(form, "status") as "available",
    allergens: all(form, "allergens") as never[],
    dietary: all(form, "dietary") as never[],
    prices: all(form, "priceAmount")
      .map((price, i) => ({ price, label: labels[i] }))
      .filter((p) => p.price.trim() !== ""),
  };
}

// Runs an edit and refreshes the restaurant's editor page.
async function editRestaurant(locale: string, restaurantId: string, run: (ctx: Ctx) => Promise<unknown>) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() => run(ctx));
  revalidatePath(`/${locale}/dashboard/restaurants/${restaurantId}`);
  return result;
}

export async function createRestaurantAction(locale: string, _prev: unknown, form: FormData) {
  const { ctx } = await requireSession();
  let id = "";
  const result = await toActionResult(async () => {
    id = await catalog.createRestaurant(ctx, restaurantFields(form));
  });
  return result.ok ? redirect({ href: `/dashboard/restaurants/${id}`, locale }) : result;
}

export async function updateRestaurantAction(locale: string, restaurantId: string, _prev: unknown, form: FormData) {
  return editRestaurant(locale, restaurantId, (ctx) => catalog.updateRestaurant(ctx, restaurantId, restaurantFields(form)));
}

export async function createMenuAction(locale: string, restaurantId: string, _prev: unknown, form: FormData) {
  return editRestaurant(locale, restaurantId, (ctx) => catalog.createMenu(ctx, { restaurantId, name: text(form, "name") }));
}

export async function deleteMenuAction(locale: string, restaurantId: string, menuId: string) {
  return editRestaurant(locale, restaurantId, (ctx) => catalog.deleteMenu(ctx, menuId));
}

export async function createSectionAction(locale: string, restaurantId: string, menuId: string, _prev: unknown, form: FormData) {
  return editRestaurant(locale, restaurantId, (ctx) =>
    catalog.createSection(ctx, { menuId, name: text(form, "name"), description: text(form, "description") }),
  );
}

export async function deleteSectionAction(locale: string, restaurantId: string, sectionId: string) {
  return editRestaurant(locale, restaurantId, (ctx) => catalog.deleteSection(ctx, sectionId));
}

export async function createItemAction(locale: string, restaurantId: string, sectionId: string, _prev: unknown, form: FormData) {
  return editRestaurant(locale, restaurantId, (ctx) => catalog.createItem(ctx, { sectionId, ...itemFields(form) }));
}

export async function updateItemAction(locale: string, restaurantId: string, itemId: string, _prev: unknown, form: FormData) {
  return editRestaurant(locale, restaurantId, (ctx) => catalog.updateItem(ctx, itemId, itemFields(form)));
}

export async function deleteItemAction(locale: string, restaurantId: string, itemId: string) {
  return editRestaurant(locale, restaurantId, (ctx) => catalog.deleteItem(ctx, itemId));
}

export async function reorderMenusAction(locale: string, restaurantId: string, ids: string[]) {
  return editRestaurant(locale, restaurantId, (ctx) => catalog.reorderMenus(ctx, { restaurantId, ids }));
}

export async function reorderSectionsAction(locale: string, restaurantId: string, menuId: string, ids: string[]) {
  return editRestaurant(locale, restaurantId, (ctx) => catalog.reorderSections(ctx, { menuId, ids }));
}

export async function reorderItemsAction(locale: string, restaurantId: string, sectionId: string, ids: string[]) {
  return editRestaurant(locale, restaurantId, (ctx) => catalog.reorderItems(ctx, { sectionId, ids }));
}
