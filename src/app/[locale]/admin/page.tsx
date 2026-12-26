import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { inputClass } from "@/components/action-form";
import { Link } from "@/i18n/navigation";
import { searchOrganizations } from "@/server/admin";
import { asPlatformAdmin } from "@/server/session";
import { planLabel } from "./plan-label";

export default function AdminPage({ searchParams }: PageProps<"/[locale]/admin">) {
  return (
    <Suspense>
      <Search searchParams={searchParams} />
    </Suspense>
  );
}

async function Search({ searchParams }: Pick<PageProps<"/[locale]/admin">, "searchParams">) {
  const { q } = await searchParams;
  const query = (typeof q === "string" ? q : "").slice(0, 200);
  const results = await asPlatformAdmin((ctx) => searchOrganizations(ctx, query));
  const [t, format, plans] = await Promise.all([getTranslations("Admin"), getFormatter(), Promise.all(results.map((o) => planLabel(o.effective)))]);
  const date = (d: Date | null) => (d ? format.dateTime(d, { dateStyle: "medium" }) : "—");

  return (
    <>
      <form className="flex gap-2" role="search">
        <input name="q" defaultValue={query} placeholder={t("searchPlaceholder")} aria-label={t("search")} className={`${inputClass} flex-1`} />
        <button className="rounded-md bg-black px-3 py-1.5 text-sm font-medium text-white dark:bg-white dark:text-black">{t("search")}</button>
      </form>
      <p className="text-sm text-zinc-500">{query ? t("results", { count: results.length }) : t("newest")}</p>
      <table className="w-full text-left text-sm">
        <thead className="text-zinc-500">
          <tr>
            <th className="py-1 font-normal">{t("organization")}</th>
            <th className="py-1 font-normal">{t("plan")}</th>
            <th className="py-1 font-normal">{t("owners")}</th>
            <th className="py-1 font-normal">{t("signedUp")}</th>
            <th className="py-1 font-normal">{t("lastActivity")}</th>
          </tr>
        </thead>
        <tbody>
          {results.map((o, i) => (
            <tr key={o.id} className="border-t border-zinc-200 align-top dark:border-zinc-800">
              <td className="py-2">
                <Link href={`/admin/organizations/${o.id}`} className="underline">{o.name}</Link>
                {o.suspendedAt && <span className="ml-2 text-red-600">{t("suspendedBadge")}</span>}
              </td>
              <td className="py-2">{plans[i]}</td>
              <td className="py-2">{o.owners.join(", ")}</td>
              <td className="py-2">{date(o.createdAt)}</td>
              <td className="py-2">{date(o.lastActivity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
