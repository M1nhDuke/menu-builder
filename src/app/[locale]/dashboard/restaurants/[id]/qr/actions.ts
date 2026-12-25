"use server";

import { revalidatePath } from "next/cache";
import { toActionResult } from "@/server/action-result";
import { createQrCode, deleteQrCode } from "@/server/qr-codes";
import { requireSession } from "@/server/session";

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

export async function createQrCodeAction(locale: string, restaurantId: string, _prev: unknown, form: FormData) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() =>
    createQrCode(ctx, { restaurantId, label: text(form, "label"), menuId: text(form, "menuId"), color: text(form, "color") }),
  );
  revalidatePath(`/${locale}/dashboard/restaurants/${restaurantId}/qr`);
  return result;
}

export async function deleteQrCodeAction(locale: string, restaurantId: string, code: string) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() => deleteQrCode(ctx, code));
  revalidatePath(`/${locale}/dashboard/restaurants/${restaurantId}/qr`);
  return result;
}
