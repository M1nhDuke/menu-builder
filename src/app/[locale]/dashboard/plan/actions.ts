"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionResult } from "@/server/action-result";
import { openBillingPortal, openCheckout } from "@/server/billing";
import { startTrial } from "@/server/plans";
import { requireSession } from "@/server/session";

export async function startTrialAction(locale: string) {
  const { ctx } = await requireSession();
  return toActionResult(async () => {
    await startTrial(ctx);
    revalidatePath(`/${locale}/dashboard`, "layout"); // the new plan shows across the dashboard
  });
}

// Both send the owner to a Stripe page; errors come back as codes for the form.
export async function checkoutAction(locale: string, plan: string, interval: string) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() => openCheckout(ctx, { plan: plan as "pro", interval: interval as "month", locale: locale as "en" }));
  if (!result.ok) return result;
  redirect(result.value);
}

export async function billingPortalAction(locale: string) {
  const { ctx } = await requireSession();
  const result = await toActionResult(() => openBillingPortal(ctx, { locale: locale as "en" }));
  if (!result.ok) return result;
  redirect(result.value);
}
