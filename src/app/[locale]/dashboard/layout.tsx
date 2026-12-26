import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Link } from "@/i18n/navigation";
import { requireSession } from "@/server/session";
import { OrganizationSwitcher } from "./organization-switcher";
import { SignOutButton } from "./sign-out-button";

export default function DashboardLayout({ children }: LayoutProps<"/[locale]/dashboard">) {
  return (
    <div className="flex flex-1 flex-col">
      <Suspense fallback={<header className="h-16 border-b border-zinc-200 dark:border-zinc-800" />}>
        <DashboardHeader />
      </Suspense>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-6">{children}</main>
    </div>
  );
}

async function DashboardHeader() {
  const { user, organizations, active } = await requireSession();
  const t = await getTranslations("Dashboard");

  return (
    <>
    <header className="flex flex-wrap items-center justify-between gap-4 border-b print:hidden border-zinc-200 p-4 dark:border-zinc-800">
      <nav className="flex items-center gap-4 text-sm">
        <Link href="/dashboard" className="font-semibold">{t("home")}</Link>
        {active.role === "owner" && <Link href="/dashboard/team">{t("team")}</Link>}
        {active.role === "owner" && <Link href="/dashboard/plan">{t("plan")}</Link>}
        <Link href="/dashboard/settings">{t("settings")}</Link>
        {user.platformAdmin && <Link href="/admin">{t("admin")}</Link>}
      </nav>
      <div className="flex items-center gap-4">
        {organizations.length > 1 && (
          <OrganizationSwitcher label={t("switchOrganization")} organizations={organizations} activeId={active.id} />
        )}
        <LocaleSwitcher />
        <SignOutButton label={t("signOut")} />
      </div>
    </header>
    {active.suspendedAt && <p role="alert" className="bg-red-50 p-3 text-center text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{t("suspended")}</p>}
    </>
  );
}
