import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export async function LocaleSwitcher({ href = "/" }: { href?: string }) {
  const [t, current] = await Promise.all([getTranslations("LocaleSwitcher"), getLocale()]);

  return (
    <nav aria-label={t("label")} className="flex gap-3 text-sm">
      {routing.locales.map((locale) => (
        <Link
          key={locale}
          href={href}
          locale={locale}
          aria-current={locale === current ? "true" : undefined}
          className="aria-[current]:font-semibold aria-[current]:underline"
        >
          {t(locale)}
        </Link>
      ))}
    </nav>
  );
}
