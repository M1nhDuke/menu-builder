"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ActionForm, Input, inputClass } from "@/components/action-form";
import { ALLERGENS, DIETARY_TAGS, ICONS, ITEM_STATUSES } from "@/lib/dietary";
import type { ActionResult } from "@/server/action-result";

type Price = { label: string; price: string };

export type ItemDefaults = {
  name: string;
  description: string;
  status: string;
  allergens: string[];
  dietary: string[];
  prices: Price[];
};

const empty: ItemDefaults = { name: "", description: "", status: "available", allergens: [], dietary: [], prices: [{ label: "", price: "" }] };

export function ItemForm({
  action,
  submit,
  saved,
  currency,
  defaults = empty,
}: {
  action: (prev: ActionResult | null, form: FormData) => Promise<ActionResult>;
  submit: string;
  saved?: string;
  currency: string;
  defaults?: ItemDefaults;
}) {
  const t = useTranslations("Catalog");
  const tAllergens = useTranslations("Allergens");
  const tDietary = useTranslations("Dietary");
  const tStatus = useTranslations("ItemStatus");
  const [prices, setPrices] = useState<Price[]>(defaults.prices);

  return (
    <ActionForm action={action} submit={submit} saved={saved} className="flex flex-col gap-3 rounded-md bg-zinc-50 p-3 dark:bg-zinc-900">
      <div className="flex flex-wrap gap-3">
        <Input label={t("itemName")} name="name" required defaultValue={defaults.name} />
        <Input label={t("description")} name="description" defaultValue={defaults.description} />
        <label className="flex flex-col gap-1 text-sm">
          {t("availability")}
          <select name="status" defaultValue={defaults.status} className={inputClass}>
            {ITEM_STATUSES.map((s) => (
              <option key={s} value={s}>{tStatus(s)}</option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t("prices", { currency })}</legend>
        {prices.map((p, i) => (
          <div key={i} className="flex items-end gap-2">
            <Input label={t("priceLabel")} name="priceLabel" defaultValue={p.label} placeholder={t("priceLabelHint")} size={12} />
            <Input label={t("price")} name="priceAmount" defaultValue={p.price} inputMode="decimal" size={7} required={i === 0} />
            {prices.length > 1 && (
              <button type="button" className="pb-1 text-sm underline" onClick={() => setPrices(prices.filter((_, j) => j !== i))}>
                {t("removePrice")}
              </button>
            )}
          </div>
        ))}
        {prices.length < 10 && (
          <button type="button" className="w-fit text-sm underline" onClick={() => setPrices([...prices, { label: "", price: "" }])}>
            {t("addPrice")}
          </button>
        )}
      </fieldset>

      <Checkboxes legend={t("allergens")} name="allergens" codes={ALLERGENS} checked={defaults.allergens} label={(c) => tAllergens(c)} />
      <Checkboxes legend={t("dietary")} name="dietary" codes={DIETARY_TAGS} checked={defaults.dietary} label={(c) => tDietary(c)} />
    </ActionForm>
  );
}

function Checkboxes<C extends keyof typeof ICONS>({
  legend,
  name,
  codes,
  checked,
  label,
}: {
  legend: string;
  name: string;
  codes: readonly C[];
  checked: string[];
  label: (code: C) => string;
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {codes.map((code) => (
          <label key={code} className="flex items-center gap-1 text-sm">
            <input type="checkbox" name={name} value={code} defaultChecked={checked.includes(code)} />
            <span aria-hidden>{ICONS[code]}</span> {label(code)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
