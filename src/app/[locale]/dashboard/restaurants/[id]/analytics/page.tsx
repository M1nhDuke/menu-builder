import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { getRestaurantForEditor } from "@/server/catalog";
import { DomainError } from "@/server/errors";
import { getScanStats } from "@/server/scans";
import { requireSession } from "@/server/session";
import { ScanCharts } from "./scan-charts";

const RANGES = [7, 30, 90, 365];

export default function AnalyticsPage({ params, searchParams }: PageProps<"/[locale]/dashboard/restaurants/[id]/analytics">) {
  return (
    <Suspense>
      <Analytics params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Analytics({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query, { ctx }, t, locale] = await Promise.all([params, searchParams, requireSession(), getTranslations("Analytics"), getLocale()]);
  const days = RANGES.includes(Number(query.days)) ? Number(query.days) : 30;
  const [restaurant, stats] = await Promise.all([getRestaurantForEditor(ctx, id), getScanStats(ctx, id, { days })]).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const languageName = new Intl.DisplayNames([locale], { type: "language" });

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title", { name: restaurant.name })}</h1>
        <Link href={`/dashboard/restaurants/${restaurant.id}`} className="text-sm underline">← {t("back")}</Link>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("intro")}</p>

      <nav className="flex flex-wrap gap-2 text-sm">
        {RANGES.map((r) => (
          <Link
            key={r}
            href={`/dashboard/restaurants/${restaurant.id}/analytics?days=${r}`}
            aria-current={r === days ? "page" : undefined}
            className={`rounded-full border px-3 py-1 ${r === days ? "border-zinc-900 font-semibold dark:border-white" : "border-zinc-300 text-zinc-600"}`}
          >
            {t("range", { days: r })}
          </Link>
        ))}
      </nav>

      <p className="text-3xl font-semibold">{t("total", { count: stats.total })}</p>
      {stats.total === 0 ? (
        <p className="text-sm text-zinc-500">{t("empty")}</p>
      ) : (
        <ScanCharts
          locale={locale}
          labels={{ perDay: t("perDay"), perTable: t("perTable"), perLanguage: t("perLanguage"), scans: t("scans") }}
          perDay={stats.perDay}
          perTable={stats.perTable.map((r) => ({ name: r.table ?? t("noTable"), scans: r.scans }))}
          perLanguage={stats.perLanguage.map((r) => ({ name: languageName.of(r.locale) ?? r.locale, scans: r.scans }))}
        />
      )}
    </>
  );
}
