"use client";

import { useTranslations } from "next-intl";
import { ActionForm, Input, inputClass } from "@/components/action-form";
import type { ActionResult } from "@/server/action-result";

export function RestaurantForm({
  action,
  locales,
  submit,
  saved,
  defaults,
}: {
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  locales: { code: string; name: string }[];
  submit: string;
  saved?: string;
  defaults: { name?: string; slug?: string; currency: string; defaultLocale: string };
}) {
  const t = useTranslations("Catalog");
  return (
    <ActionForm action={action} submit={submit} saved={saved} className="flex flex-col gap-3">
      <Input label={t("name")} name="name" required defaultValue={defaults.name} />
      <Input label={t("slug")} name="slug" required defaultValue={defaults.slug} pattern="[a-z0-9][a-z0-9\-]{1,58}[a-z0-9]" />
      <p className="-mt-2 text-xs text-zinc-500">{t("slugHint")}</p>
      <div className="flex gap-3">
        <Input label={t("currency")} name="currency" required defaultValue={defaults.currency} maxLength={3} size={4} />
        <label className="flex flex-col gap-1 text-sm">
          {t("defaultLocale")}
          <select name="defaultLocale" defaultValue={defaults.defaultLocale} className={inputClass}>
            {locales.map((l) => (
              <option key={l.code} value={l.code}>{l.name}</option>
            ))}
          </select>
        </label>
      </div>
    </ActionForm>
  );
}
