import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export default async function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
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
