"use server";

import { headers } from "next/headers";
import { redirect } from "@/i18n/navigation";
import { auth } from "@/server/auth";
import { toActionResult } from "@/server/action-result";
import { requireSession } from "@/server/session";
import { acceptInvitation } from "@/server/team";

export async function acceptInvitationAction(locale: string, invitationId: string) {
  const { ctx } = await requireSession();
  let organizationId = "";
  const result = await toActionResult(async () => {
    organizationId = await acceptInvitation(ctx, invitationId);
  });
  if (!result.ok) return result;
  // Land the user in the organization they just joined.
  await auth.api.setActiveOrganization({ headers: await headers(), body: { organizationId } });
  return redirect({ href: "/dashboard", locale });
}
