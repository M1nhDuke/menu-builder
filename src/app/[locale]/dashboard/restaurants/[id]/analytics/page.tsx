import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { ANALYTICS_RANGES } from "@/lib/plans";
import { DomainError } from "@/server/errors";
import { getScanStats } from "@/server/scans";
import { requireSession } from "@/server/session";
import { ScanCharts } from "./scan-charts";

export default function AnalyticsPage({ params, searchParams }: PageProps<"/[locale]/dashboard/restaurants/[id]/analytics">) {
  return (
    <Suspense>
      <Analytics params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Analytics({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ id }, query, { ctx }, t, locale] = await Promise.all([params, searchParams, requireSession(), getTranslations("Analytics"), getLocale()]);
  const asked = ANALYTICS_RANGES.includes(Number(query.days)) ? Number(query.days) : 30;
  const stats = await getScanStats(ctx, id, { days: asked }).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    if (e instanceof DomainError && e.code === "LIMIT_HISTORY") return getScanStats(ctx, id, { days: 30 }); // a range beyond the plan
    throw e;
  });
  const days = Math.min(asked, stats.historyDays);
  const { restaurant } = stats;
  const languageName = new Intl.DisplayNames([locale], { type: "language" });

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title", { name: restaurant.name })}</h1>
        <Link href={`/dashboard/restaurants/${restaurant.id}`} className="text-sm underline">← {t("back")}</Link>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("intro")}</p>

      <nav className="flex flex-wrap gap-2 text-sm">
        {ANALYTICS_RANGES.map((r) =>
          r > stats.historyDays ? (
            <span key={r} title={t("locked")} className="rounded-full border border-dashed border-zinc-300 px-3 py-1 text-zinc-400">
              🔒 {t("range", { days: r })}
            </span>
          ) : (
          <Link
            key={r}
            href={`/dashboard/restaurants/${restaurant.id}/analytics?days=${r}`}
            aria-current={r === days ? "page" : undefined}
            className={`rounded-full border px-3 py-1 ${r === days ? "border-zinc-900 font-semibold dark:border-white" : "border-zinc-300 text-zinc-600"}`}
          >
            {t("range", { days: r })}
          </Link>
          ),
        )}
      </nav>
      {ANALYTICS_RANGES.some((r) => r > stats.historyDays) && <p className="text-xs text-zinc-500">{t("locked")}</p>}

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
