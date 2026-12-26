"use server";

import { revalidatePath } from "next/cache";
import { extendTrial, setComplimentaryPlan, setSuspended } from "@/server/admin";
import { toActionResult } from "@/server/action-result";
import { asPlatformAdmin } from "@/server/session";

const field = (form: FormData, name: string) => String(form.get(name) ?? "");

async function run(locale: string, organizationId: string, change: Parameters<typeof asPlatformAdmin>[0]) {
  const result = await toActionResult(() => asPlatformAdmin(change));
  if (result.ok) revalidatePath(`/${locale}/admin/organizations/${organizationId}`);
  return result;
}

export async function complimentaryAction(locale: string, organizationId: string, _prev: unknown, form: FormData) {
  return run(locale, organizationId, (ctx) =>
    setComplimentaryPlan(ctx, { organizationId, plan: field(form, "plan") as "none", until: field(form, "until"), note: field(form, "note") }),
  );
}

export async function trialAction(locale: string, organizationId: string, _prev: unknown, form: FormData) {
  return run(locale, organizationId, (ctx) => extendTrial(ctx, { organizationId, until: field(form, "until"), note: field(form, "note") }));
}

export async function suspendAction(locale: string, organizationId: string, suspended: boolean, _prev: unknown, form: FormData) {
  return run(locale, organizationId, (ctx) => setSuspended(ctx, { organizationId, suspended, note: field(form, "note") }));
}
