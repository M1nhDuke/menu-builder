import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ActionForm, Input } from "@/components/action-form";
import { requireSession } from "@/server/session";
import { deleteOrganizationAction, deleteUserAction } from "./actions";

export default function SettingsPage() {
  return (
    <Suspense>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  const { user, organizations, active } = await requireSession();
  const [t, tRoles, locale] = await Promise.all([getTranslations("Settings"), getTranslations("Roles"), getLocale()]);

  return (
    <>
      <h1 className="text-2xl font-semibold">{t("title")}</h1>

      {active.role === "owner" && (
        <section className="flex flex-col gap-3">
          <h2 className="font-semibold">{t("organization", { name: active.name })}</h2>
          <p className="text-sm">
            <a href={`/${locale}/dashboard/settings/export`} className="underline">{t("export")}</a>
            <span className="text-zinc-500"> · {t("exportNote")}</span>
          </p>
          <ActionForm action={deleteOrganizationAction.bind(null, locale)} submit={t("deleteOrganization")} variant="danger" className="flex flex-col items-start gap-2">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("deleteOrganizationNote")}</p>
            <Input label={t("typeName", { name: active.name })} name="confirmation" required autoComplete="off" />
          </ActionForm>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">{t("profile")}</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-zinc-500">{t("name")}</dt>
          <dd>{user.name}</dd>
          <dt className="text-zinc-500">{t("email")}</dt>
          <dd>{user.email}</dd>
          <dt className="text-zinc-500">{t("memberships")}</dt>
          <dd>
            <ul>
              {organizations.map((o) => (
                <li key={o.id}>{o.name} · {tRoles(o.role as "owner")}</li>
              ))}
            </ul>
          </dd>
        </dl>
        <ActionForm action={deleteUserAction.bind(null, locale)} submit={t("deleteUser")} variant="danger" className="flex flex-col items-start gap-2">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("deleteUserNote")}</p>
          <Input label={t("typeEmail", { email: user.email })} name="confirmation" type="email" required autoComplete="off" />
        </ActionForm>
      </section>
    </>
  );
}
