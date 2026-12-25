"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { parsePrice } from "@/lib/money";
import { toActionResult } from "@/server/action-result";
import * as catalog from "@/server/catalog";
import { DomainError } from "@/server/errors";
import { requireSession } from "@/server/session";

// Thin adapters: session → Ctx, FormData → service input, errors → codes the UI translates.

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

function restaurantFields(form: FormData) {
  return {
    name: text(form, "name"),
    slug: text(form, "slug"),
    currency: text(form, "currency"),
    defaultLocale: text(form, "defaultLocale"),
  };
}

function itemFields(form: FormData, currency: string) {
  const price = parsePrice(text(form, "price"), currency);
  if (price === null) throw new DomainError("INVALID_PRICE");
  return { name: text(form, "name"), description: text(form, "description"), price };
}

async function editing(locale: string, restaurantId: string, run: (ctx: Awaited<ReturnType<typeof requireSession>>["ctx"]) => Promise<unknown>) {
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
  return editing(locale, restaurantId, (ctx) => catalog.updateRestaurant(ctx, restaurantId, restaurantFields(form)));
}

export async function createMenuAction(locale: string, restaurantId: string, _prev: unknown, form: FormData) {
  return editing(locale, restaurantId, (ctx) => catalog.createMenu(ctx, { restaurantId, name: text(form, "name") }));
}

export async function deleteMenuAction(locale: string, restaurantId: string, menuId: string) {
  return editing(locale, restaurantId, (ctx) => catalog.deleteMenu(ctx, menuId));
}

export async function createSectionAction(locale: string, restaurantId: string, menuId: string, _prev: unknown, form: FormData) {
  return editing(locale, restaurantId, (ctx) =>
    catalog.createSection(ctx, { menuId, name: text(form, "name"), description: text(form, "description") }),
  );
}

export async function deleteSectionAction(locale: string, restaurantId: string, sectionId: string) {
  return editing(locale, restaurantId, (ctx) => catalog.deleteSection(ctx, sectionId));
}

// `currency` comes from the editor page; a tampered value only rescales the user's own typed price.
export async function createItemAction(locale: string, restaurantId: string, sectionId: string, currency: string, _prev: unknown, form: FormData) {
  return editing(locale, restaurantId, (ctx) => catalog.createItem(ctx, { sectionId, ...itemFields(form, currency) }));
}

export async function updateItemAction(locale: string, restaurantId: string, itemId: string, currency: string, _prev: unknown, form: FormData) {
  return editing(locale, restaurantId, (ctx) => catalog.updateItem(ctx, itemId, itemFields(form, currency)));
}

export async function deleteItemAction(locale: string, restaurantId: string, itemId: string) {
  return editing(locale, restaurantId, (ctx) => catalog.deleteItem(ctx, itemId));
}
