"use server";

import { revalidatePath } from "next/cache";
import { toActionResult } from "@/server/action-result";
import { requireSession } from "@/server/session";
import { saveMenuTranslation, setRestaurantLocales } from "@/server/translations";

// Fields are named "<kind>:<id>:<field>" (plus "name" for the menu itself).
function translationFields(form: FormData) {
  const rows = { sections: new Map<string, Record<string, string>>(), items: new Map<string, Record<string, string>>(), prices: new Map<string, Record<string, string>>() };
  const kinds = { section: rows.sections, item: rows.items, price: rows.prices } as const;
  for (const [key, value] of form.entries()) {
    const [kind, id, field] = key.split(":");
    const map = kinds[kind as keyof typeof kinds];
    if (map && id && field) map.set(id, { ...map.get(id), [field]: String(value) });
  }
  // A field the page did not render (no original description) means "no translation".
  const texts = (m: Map<string, Record<string, string>>) => [...m].map(([id, f]) => ({ id, name: f.name ?? "", description: f.description ?? "" }));
  return {
    name: String(form.get("name") ?? ""),
    sections: texts(rows.sections),
    items: texts(rows.items),
    prices: [...rows.prices].map(([id, f]) => ({ id, label: f.label ?? "" })),
  };
}

export async function saveTranslationAction(locale: string, restaurantId: string, menuId: string, lang: string, _prev: unknown, form: FormData) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() => saveMenuTranslation(ctx, menuId, lang, translationFields(form)));
  revalidatePath(`/${locale}/dashboard/restaurants/${restaurantId}`, "layout");
  return result;
}

export async function setLocalesAction(locale: string, restaurantId: string, _prev: unknown, form: FormData) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() => setRestaurantLocales(ctx, restaurantId, form.getAll("locales").map(String)));
  revalidatePath(`/${locale}/dashboard/restaurants/${restaurantId}`);
  return result;
}
