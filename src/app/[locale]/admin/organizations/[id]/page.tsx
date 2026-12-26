import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ActionForm, Input, inputClass } from "@/components/action-form";
import { getOrganizationForAdmin } from "@/server/admin";
import { asPlatformAdmin } from "@/server/session";
import { planLabel } from "../../plan-label";
import { complimentaryAction, suspendAction, trialAction } from "./actions";

export default function AdminOrganizationPage({ params }: PageProps<"/[locale]/admin/organizations/[id]">) {
  return (
    <Suspense>
      <AdminOrganization params={params} />
    </Suspense>
  );
}

async function AdminOrganization({ params }: Pick<PageProps<"/[locale]/admin/organizations/[id]">, "params">) {
  const { id } = await params;
  const org = await asPlatformAdmin((ctx) => getOrganizationForAdmin(ctx, id));
  const [t, tPlan, tRoles, format, locale] = await Promise.all([getTranslations("Admin"), getTranslations("Plan"), getTranslations("Roles"), getFormatter(), getLocale()]);
  const date = (d: Date | null | undefined) => (d ? format.dateTime(d, { dateStyle: "medium" }) : "—");
  const sub = org.subscription;
  const note = <Input label={t("note")} name="note" required maxLength={1000} autoComplete="off" />;
  const stripeWarning = org.paying && <p className="text-sm text-amber-700 dark:text-amber-400">{t("stripeKeepsCharging")}</p>;

  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">{org.name}</h1>
        <p className="text-sm text-zinc-500">
          {t("signedUp")}: {date(org.createdAt)} · {t("lastActivity")}: {date(org.lastActivity)}
        </p>
        {org.suspendedAt && <p className="font-medium text-red-600">{t("suspendedSince", { date: date(org.suspendedAt) })}</p>}
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t("members")}</h2>
        <ul className="text-sm">
          {org.members.map((m) => (
            <li key={m.email}>{m.name} · {m.email} · {tRoles(m.role as "owner")}</li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t("restaurants")}</h2>
        <ul className="text-sm">
          {org.restaurants.map((r) => (
            <li key={r.id}><a href={`/m/${r.slug}`} className="underline">{r.name}</a> · /m/{r.slug}</li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t("plan")}</h2>
        <p className="text-sm">{await planLabel(org.effective)}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-zinc-500">{t("subscription")}</dt>
          <dd>
            {sub?.plan
              ? `${tPlan(`plans.${sub.plan}`)} · ${sub.status} · ${sub.interval} · ${sub.amount != null ? format.number(sub.amount / 100, { style: "currency", currency: "EUR" }) : "—"} · ${t("periodEnd")} ${date(sub.currentPeriodEnd)}${sub.cancelAtPeriodEnd ? ` · ${t("canceling")}` : ""}`
              : "—"}
            {org.stripeCustomerUrl && <> · <a href={org.stripeCustomerUrl} className="underline" target="_blank" rel="noreferrer">{t("stripe")}</a></>}
          </dd>
          <dt className="text-zinc-500">{t("trial")}</dt>
          <dd>{sub?.trialEndsAt ? t("trialEnds", { date: date(sub.trialEndsAt) }) : t("trialNever")}</dd>
          <dt className="text-zinc-500">{t("complimentary")}</dt>
          <dd>{sub?.complimentaryPlan ? `${tPlan(`plans.${sub.complimentaryPlan}`)} · ${sub.complimentaryEndsAt ? t("until", { date: date(sub.complimentaryEndsAt) }) : t("noEnd")}` : "—"}</dd>
        </dl>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">{t("grant")}</h2>
        {stripeWarning}
        <ActionForm action={complimentaryAction.bind(null, locale, org.id)} submit={t("save")} saved={t("saved")}>
          <label className="flex flex-col gap-1 text-sm">
            {t("plan")}
            <select name="plan" defaultValue={sub?.complimentaryPlan ?? "pro"} className={inputClass}>
              <option value="pro">{tPlan("plans.pro")}</option>
              <option value="business">{tPlan("plans.business")}</option>
              <option value="none">{t("endGrant")}</option>
            </select>
          </label>
          <Input label={t("untilOptional")} name="until" type="date" />
          {note}
        </ActionForm>
      </section>

      {sub?.trialEndsAt && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">{t("extendTrial")}</h2>
          <ActionForm action={trialAction.bind(null, locale, org.id)} submit={t("save")} saved={t("saved")}>
            <Input label={t("newEnd")} name="until" type="date" required />
            {note}
          </ActionForm>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">{org.suspendedAt ? t("unsuspend") : t("suspend")}</h2>
        {!org.suspendedAt && <p className="text-sm text-zinc-500">{t("suspendNote")}</p>}
        {!org.suspendedAt && stripeWarning}
        <ActionForm action={suspendAction.bind(null, locale, org.id, !org.suspendedAt)} submit={org.suspendedAt ? t("unsuspend") : t("suspend")} variant={org.suspendedAt ? "primary" : "danger"}>
          {note}
        </ActionForm>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">{t("history")}</h2>
        {org.actions.length ? (
          <ul className="text-sm">
            {org.actions.map((a, i) => (
              <li key={i}>
                {date(a.createdAt)} · {a.admin ?? t("deletedAdmin")} · {t(`kinds.${a.kind}`)}{a.detail ? ` (${a.detail})` : ""} · {a.note}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">{t("noHistory")}</p>
        )}
      </section>
    </>
  );
}
