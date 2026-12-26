import { getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { requirePlatformAdmin } from "@/server/admin";
import { asPlatformAdmin } from "@/server/session";

export default function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  return (
    <Suspense>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

// Guarded here too, so a non-admin's 404 doesn't come inside the admin header.
async function AdminShell({ children }: { children: ReactNode }) {
  await asPlatformAdmin(requirePlatformAdmin);
  const t = await getTranslations("Admin");
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex items-center gap-4 border-b border-zinc-200 p-4 text-sm dark:border-zinc-800">
        <Link href="/admin" className="font-semibold">{t("title")}</Link>
        <Link href="/dashboard">{t("backToDashboard")}</Link>
      </header>
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6">{children}</main>
    </div>
  );
}
