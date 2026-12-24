import { getLocale } from "next-intl/server";
import { headers } from "next/headers";
import { db } from "@/db";
import { redirect } from "@/i18n/navigation";
import { auth } from "./auth";
import type { Ctx } from "./context";

// Adapter from an incoming request to a service Ctx. Unauthenticated or
// unverified visitors are sent to sign-in, so callers can assume an actor.
export async function requireSession() {
  const session = await auth.api.getSession({ headers: await headers() });
  const orgId = session?.session.activeOrganizationId;
  if (!session || !session.user.emailVerified || !orgId) {
    return redirect({ href: "/sign-in", locale: await getLocale() });
  }
  const ctx: Ctx = { db, actor: { userId: session.user.id, orgId } };
  return { ctx, user: session.user };
}
