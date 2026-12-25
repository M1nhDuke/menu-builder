"use server";

import { revalidatePath } from "next/cache";
import { toActionResult } from "@/server/action-result";
import { startTrial } from "@/server/plans";
import { requireSession } from "@/server/session";

export async function startTrialAction(locale: string) {
  const { ctx } = await requireSession();
  return toActionResult(async () => {
    await startTrial(ctx);
    revalidatePath(`/${locale}/dashboard`, "layout"); // the new plan shows across the dashboard
  });
}
