import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Link } from "@/i18n/navigation";

export default async function Home() {
  const t = await getTranslations("Home");

  return (
    <div className="flex flex-1 flex-col bg-zinc-50 dark:bg-black">
      <header className="flex items-center justify-end gap-6 p-4">
        <LocaleSwitcher />
        <Link href="/sign-in" className="text-sm underline">{t("signIn")}</Link>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 py-24">
        <h1 className="text-4xl font-semibold tracking-tight text-black dark:text-zinc-50">
          {t("title")}
        </h1>
        <p className="max-w-xl text-lg leading-8 text-zinc-600 dark:text-zinc-400">
          {t("tagline")}
        </p>
        <Link href="/sign-up" className="w-fit rounded-full bg-black px-5 py-3 font-medium text-white dark:bg-white dark:text-black">
          {t("cta")}
        </Link>
      </main>
    </div>
  );
}
