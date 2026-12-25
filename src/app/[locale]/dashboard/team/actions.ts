"use server";

import { revalidatePath } from "next/cache";
import { toActionResult } from "@/server/action-result";
import { requireSession } from "@/server/session";
import { changeRole, inviteMember, removeMember } from "@/server/team";

// Thin adapters: session → Ctx, form → service input, errors → codes.

export async function inviteAction(locale: string, _prev: unknown, form: FormData) {
  const { ctx } = await requireSession();
  return toActionResult(async () => {
    await inviteMember(ctx, { email: String(form.get("email")), role: form.get("role") as "editor", locale: locale as "en" });
    revalidatePath(`/${locale}/dashboard/team`);
  });
}

export async function changeRoleAction(locale: string, memberId: string, _prev: unknown, form: FormData) {
  const { ctx } = await requireSession();
  return toActionResult(async () => {
    await changeRole(ctx, { memberId, role: form.get("role") as "editor" });
    revalidatePath(`/${locale}/dashboard`, "layout");
  });
}

export async function removeMemberAction(locale: string, memberId: string) {
  const { ctx } = await requireSession();
  return toActionResult(async () => {
    await removeMember(ctx, memberId);
    revalidatePath(`/${locale}/dashboard/team`);
  });
}
