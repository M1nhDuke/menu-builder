import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ActionForm, Input, inputClass } from "@/components/action-form";
import { Link } from "@/i18n/navigation";
import { createQrCodeAction, deleteQrCodeAction } from "./actions";
import { loadQrCodes } from "./data";

export default function QrCodesPage({ params }: PageProps<"/[locale]/dashboard/restaurants/[id]/qr">) {
  return (
    <Suspense>
      <QrCodes params={params} />
    </Suspense>
  );
}

async function QrCodes({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, t, locale] = await Promise.all([params, getTranslations("Qr"), getLocale()]);
  const { restaurant, codes } = await loadQrCodes(id);
  const rid = restaurant.id;

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title", { name: restaurant.name })}</h1>
        <Link href={`/dashboard/restaurants/${rid}`} className="text-sm underline">← {t("backToEditor")}</Link>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("intro")}</p>

      <ActionForm action={createQrCodeAction.bind(null, locale, rid)} submit={t("create")} saved={t("created")}>
        <Input label={t("label")} name="label" placeholder={t("labelHint")} maxLength={40} />
        {restaurant.menus.length > 1 && (
          <label className="flex flex-col gap-1 text-sm">
            {t("menu")}
            <select name="menuId" className={inputClass} defaultValue="">
              <option value="">{t("allMenus")}</option>
              {restaurant.menus.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm">
          {t("color")}
          <input type="color" name="color" defaultValue="#000000" className="h-9 w-16 rounded border border-zinc-300" />
        </label>
      </ActionForm>

      {codes.length > 0 && (
        <>
          <Link href={`/dashboard/restaurants/${rid}/qr/print`} className="w-fit rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-white dark:text-zinc-900">
            {t("printCards")}
          </Link>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {codes.map((c) => (
              <li key={c.id} className="flex flex-col items-center gap-2 rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-800">
                <div className="w-full max-w-40" dangerouslySetInnerHTML={{ __html: c.svg }} />
                <p className="font-medium">{c.label ?? t("noLabel")}</p>
                {c.menuName && <p className="text-zinc-500">{c.menuName}</p>}
                <p className="font-mono text-xs text-zinc-500">/q/{c.id}</p>
                <div className="flex gap-3">
                  <a href={`/api/qr/${c.id}?format=svg`} className="underline">SVG</a>
                  <a href={`/api/qr/${c.id}?format=png`} className="underline">PNG</a>
                </div>
                <ActionForm action={deleteQrCodeAction.bind(null, locale, rid, c.id)} submit={t("delete")} variant="danger" />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
