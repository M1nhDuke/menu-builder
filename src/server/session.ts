import { getLocale } from "next-intl/server";
import { headers } from "next/headers";
import { cache } from "react";
import { db } from "@/db";
import { redirect } from "@/i18n/navigation";
import { auth } from "./auth";
import type { Ctx } from "./context";
import { listOrganizationsOf } from "./organizations";

// The signed-in, verified user, or null. Never redirects.
export const getVerifiedSession = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user.emailVerified ? session : null;
});

// Adapter from an incoming request to a service Ctx. Unauthenticated or
// unverified visitors are sent to sign-in, so callers can assume an actor.
export const requireSession = cache(async () => {
  const session = await getVerifiedSession();
  if (!session) {
    return redirect({ href: "/sign-in", locale: await getLocale() });
  }
  // The active org may be stale (e.g. the user was removed from it): fall back to their first org.
  const organizations = await listOrganizationsOf({ db, actor: null }, session.user.id);
  const active = organizations.find((o) => o.id === session.session.activeOrganizationId) ?? organizations[0];
  if (!active) return redirect({ href: "/sign-in", locale: await getLocale() });
  const ctx: Ctx = { db, actor: { userId: session.user.id, orgId: active.id } };
  return { ctx, user: session.user, organizations, active };
});
