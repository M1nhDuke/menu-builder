import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { listOrganizationsOf } from "@/server/organizations";
import { requireSession } from "@/server/session";
import { SignOutButton } from "./sign-out-button";

export default function DashboardPage() {
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const { ctx, user } = await requireSession();
  const [t, orgs] = await Promise.all([getTranslations("Dashboard"), listOrganizationsOf(ctx, user.id)]);
  const org = orgs.find((o) => o.id === ctx.actor!.orgId);

  return (
    <div className="flex flex-1 flex-col">
      <header className="flex items-center justify-between border-b border-zinc-200 p-4 dark:border-zinc-800">
        <span className="font-semibold">{t("title")}</span>
        <div className="flex items-center gap-4">
          <LocaleSwitcher href="/dashboard" />
          <SignOutButton label={t("signOut")} />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-2 p-6">
        <h1 className="text-2xl font-semibold">{t("welcome", { name: user.name })}</h1>
        {org && <p className="text-zinc-600 dark:text-zinc-400">{t("organization", { name: org.name })}</p>}
        <p className="mt-6 text-zinc-500">{t("empty")}</p>
      </main>
    </div>
  );
}
