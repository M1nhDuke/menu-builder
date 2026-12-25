"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { deleteOrganization, deleteUser } from "@/server/data-rights";
import { toActionResult } from "@/server/action-result";
import { requireSession } from "@/server/session";

export async function deleteOrganizationAction(locale: string, _prev: unknown, form: FormData) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() => deleteOrganization(ctx, { confirmation: String(form.get("confirmation")) }));
  if (!result.ok) return result;
  revalidatePath(`/${locale}/dashboard`, "layout");
  redirect(`/${locale}/dashboard`); // to another organization, or a fresh empty one
}

export async function deleteUserAction(locale: string, _prev: unknown, form: FormData) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() => deleteUser(ctx, { confirmation: String(form.get("confirmation")) }));
  if (!result.ok) return result;
  redirect(`/${locale}`); // the session went with the user
}
