import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { TRIAL } from "@/lib/plans";
import { getPlanPrices } from "@/server/billing";
import { DomainError } from "@/server/errors";
import { getPlanUsage } from "@/server/plans";
import { requireSession } from "@/server/session";
import { billingPortalAction, checkoutAction, startTrialAction } from "./actions";

export default function PlanPage() {
  return (
    <Suspense>
      <Plan />
    </Suspense>
  );
}

async function Plan() {
  const { ctx } = await requireSession();
  const usage = await getPlanUsage(ctx).catch((e) => {
    if (e instanceof DomainError && e.code === "FORBIDDEN") notFound(); // owners only, like the team page
    throw e;
  });
  const [t, format, locale] = await Promise.all([getTranslations("Plan"), getFormatter(), getLocale()]);
  const until = usage.until ? format.dateTime(usage.until, { dateStyle: "long" }) : null;
  const source =
    usage.source === "complimentary" && !until
      ? t("source.complimentaryForever")
      : usage.cancelAtPeriodEnd
        ? t("source.subscriptionEnding", { plan: t(`plans.${usage.plan}`), until: until ?? "" })
        : t(`source.${usage.source}`, { until: until ?? "" });
  const prices = usage.canCheckout ? await getPlanPrices() : null;

  const bars = [
    { label: t("restaurants"), ...usage.restaurants },
    { label: t("seats"), ...usage.seats },
    ...usage.perRestaurant.flatMap((r) => [
      { label: `${t("menus")} · ${r.name}`, ...r.menus },
      { label: `${t("dishes")} · ${r.name}`, ...r.dishes },
      { label: `${t("languages")} · ${r.name}`, ...r.languages },
    ]),
  ];

  return (
    <>
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p>
        <span className="text-xl font-semibold">{t(`plans.${usage.plan}`)}</span>{" "}
        <span className="text-sm text-zinc-600 dark:text-zinc-400">· {source}</span>
      </p>
      {usage.source === "free" && usage.trialEndsAt && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("trialEnded", { date: format.dateTime(usage.trialEndsAt, { dateStyle: "long" }) })}</p>
      )}
      {usage.canStartTrial && (
        <ActionForm action={startTrialAction.bind(null, locale)} submit={t("startTrial", { days: TRIAL.days })} className="flex flex-wrap items-center gap-3">
          <span className="order-last text-sm text-zinc-500">{t("trialNote")}</span>
        </ActionForm>
      )}
      {usage.paymentFailing && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{t("paymentFailing")}</p>}
      {usage.overLimit && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">{t("overLimit")}</p>}

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">{t("usage")}</h2>
        <ul className="flex flex-col gap-3">
          {bars.map((b) => (
            <li key={b.label} className="flex flex-col gap-1 text-sm">
              <div className="flex justify-between gap-4">
                <span>{b.label}</span>
                <span className={b.used > b.limit ? "font-semibold text-amber-700" : "text-zinc-600"}>
                  {Number.isFinite(b.limit) ? t("of", { used: b.used, limit: b.limit }) : t("unlimited", { used: b.used })}
                </span>
              </div>
              {Number.isFinite(b.limit) && (
                <progress className="h-2 w-full accent-zinc-900" max={b.limit} value={Math.min(b.used, b.limit)} aria-label={b.label} />
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-1 text-sm">
        <h2 className="font-semibold">{t("features")}</h2>
        <p>{t("dishPhotos")}: {usage.limits.dishPhotos ? t("yes") : t("no")}</p>
        <p>{t("badge")}: {usage.limits.removeBadge ? t("yes") : t("no")}</p>
        <p>{t("history", { days: usage.limits.historyDays })}</p>
      </section>

      {usage.canCheckout && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">{t("upgrade")}</h2>
          {(["pro", "business"] as const).map((plan) => (
            <div key={plan} className="flex flex-wrap items-center gap-3">
              <span className="w-20 font-medium">{t(`plans.${plan}`)}</span>
              {(["month", "year"] as const).map((interval) => {
                const price = prices?.[plan][interval];
                const amount = price && format.number(price.amount / 100, { style: "currency", currency: price.currency });
                return (
                  <ActionForm key={interval} action={checkoutAction.bind(null, locale, plan, interval)} submit={amount ? t(`${interval}ly`, { price: amount }) : t(`${interval}lyNoPrice`)} />
                );
              })}
            </div>
          ))}
          <p className="text-sm text-zinc-500">{t("vat")}</p>
        </section>
      )}
      {usage.hasBillingPortal && (
        <ActionForm action={billingPortalAction.bind(null, locale)} submit={t("manageBilling")} className="flex flex-wrap items-center gap-3">
          <span className="order-last text-sm text-zinc-500">{t("manageBillingNote")}</span>
        </ActionForm>
      )}
    </>
  );
}
