"use client";

import { useTranslations } from "next-intl";
import { ActionForm, Input, inputClass } from "@/components/action-form";
import type { ActionResult } from "@/server/action-result";

export function BrandingForm({
  action,
  defaults,
}: {
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  defaults: { accentColor: string | null; phone: string; email: string; address: string; website: string; hours: string };
}) {
  const t = useTranslations("Branding");
  return (
    <ActionForm action={action} submit={t("save")} saved={t("saved")} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="useAccent" defaultChecked={!!defaults.accentColor} />
          {t("useAccent")}
        </label>
        <input type="color" name="accentColor" aria-label={t("accent")} defaultValue={defaults.accentColor ?? "#7c2d12"} className="h-9 w-16 rounded border border-zinc-300" />
      </div>
      <div className="flex flex-wrap gap-3">
        <Input label={t("phone")} name="phone" type="tel" defaultValue={defaults.phone} maxLength={40} />
        <Input label={t("email")} name="email" type="email" defaultValue={defaults.email} />
        <Input label={t("website")} name="website" type="url" defaultValue={defaults.website} placeholder="https://" />
      </div>
      <Input label={t("address")} name="address" defaultValue={defaults.address} maxLength={200} />
      <label className="flex flex-col gap-1 text-sm">
        {t("hours")}
        <textarea name="hours" rows={3} maxLength={500} defaultValue={defaults.hours} placeholder={t("hoursHint")} className={inputClass} />
      </label>
    </ActionForm>
  );
}
