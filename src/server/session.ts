import { getLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { redirect } from "@/i18n/navigation";
import { auth } from "./auth";
import type { Ctx } from "./context";
import { DomainError } from "./errors";
import { ensureOrganizationFor, listOrganizationsOf } from "./organizations";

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
  let organizations = await listOrganizationsOf({ db, actor: null }, session.user.id);
  if (!organizations.length) {
    // Every user has an organization: after deleting their last one they get a fresh, empty one.
    await ensureOrganizationFor({ db, actor: null }, session.user.id);
    organizations = await listOrganizationsOf({ db, actor: null }, session.user.id);
  }
  const active = organizations.find((o) => o.id === session.session.activeOrganizationId) ?? organizations[0];
  const ctx: Ctx = { db, actor: { userId: session.user.id, orgId: active.id } };
  return { ctx, user: session.user, organizations, active };
});

// Adapter for the admin area: anyone who isn't a platform admin, signed in or not, gets a 404.
// The services themselves check the flag (requirePlatformAdmin).
export async function asPlatformAdmin<T>(run: (ctx: Ctx) => Promise<T>) {
  const session = await getVerifiedSession();
  if (!session) notFound();
  try {
    return await run({ db, actor: { userId: session.user.id, orgId: session.session.activeOrganizationId ?? "" } });
  } catch (e) {
    if (e instanceof DomainError && e.code === "FORBIDDEN") notFound();
    throw e;
  }
}
