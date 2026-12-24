import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { organization } from "better-auth/plugins/organization";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { routing } from "@/i18n/routing";
import { sendAuthEmail } from "./email";
import { ensureOrganizationFor } from "./organizations";

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),
  user: {
    additionalFields: {
      // UI language chosen at signup; used for transactional emails.
      locale: { type: "string", required: false, defaultValue: routing.defaultLocale, input: true },
    },
  },
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
    },
  },
  account: {
    accountLinking: {
      enabled: true,
      // Link a Google login to an existing account only if that account's email was verified,
      // so an attacker can't pre-register a victim's email and inherit their Google sign-in.
      requireLocalEmailVerified: true,
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendAuthEmail("resetPassword", { to: user.email, locale: localeOf(user), url });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAuthEmail("verifyEmail", { to: user.email, locale: localeOf(user), url });
    },
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 60, max: 3 },
      "/send-verification-email": { window: 60, max: 3 },
      "/reset-password": { window: 60, max: 5 },
    },
  },
  // Hooks run outside any user request, so the services get a system Ctx (no actor).
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          await ensureOrganizationFor({ db, actor: null }, user.id);
        },
      },
    },
    session: {
      create: {
        before: async (session) => ({
          data: { ...session, activeOrganizationId: await ensureOrganizationFor({ db, actor: null }, session.userId) },
        }),
      },
    },
  },
  plugins: [
    // Orgs are created for users automatically; team invites arrive in a later ticket.
    organization({ allowUserToCreateOrganization: false }),
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;

// Email callbacks receive the base user type, without our additional fields.
function localeOf(user: object) {
  return (user as { locale?: string | null }).locale;
}
