"use server";

import { revalidatePath } from "next/cache";
import { toActionResult } from "@/server/action-result";
import { attachImage, removeImage, requestImageUpload, updateBranding, type ImageTarget } from "@/server/branding";
import { requireSession } from "@/server/session";

const refresh = (locale: string, restaurantId: string) => revalidatePath(`/${locale}/dashboard/restaurants/${restaurantId}`);

export async function requestUploadAction(target: ImageTarget, file: { contentType: string; size: number }) {
  const { ctx } = await requireSession();
  return toActionResult(() => requestImageUpload(ctx, target, file));
}

export async function attachImageAction(locale: string, restaurantId: string, target: ImageTarget, key: string) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() => attachImage(ctx, target, key));
  refresh(locale, restaurantId);
  return result;
}

export async function removeImageAction(locale: string, restaurantId: string, target: ImageTarget) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() => removeImage(ctx, target));
  refresh(locale, restaurantId);
  return result;
}

export async function updateBrandingAction(locale: string, restaurantId: string, _prev: unknown, form: FormData) {
  const { ctx } = await requireSession();
  const field = (key: string) => String(form.get(key) ?? "");
  const result = await toActionResult(() =>
    updateBranding(ctx, restaurantId, {
      accentColor: form.get("useAccent") ? field("accentColor") : "",
      phone: field("phone"),
      email: field("email"),
      address: field("address"),
      website: field("website"),
      hours: field("hours"),
    }),
  );
  refresh(locale, restaurantId);
  return result;
}
