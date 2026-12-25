import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, inputClass } from "@/components/action-form";
import { Link } from "@/i18n/navigation";
import { getTranslationTree } from "@/server/catalog";
import { DomainError } from "@/server/errors";
import { requireSession } from "@/server/session";
import { saveTranslationAction } from "../actions";

export default function TranslationsPage({ params }: PageProps<"/[locale]/dashboard/restaurants/[id]/translations/[lang]">) {
  return (
    <Suspense>
      <Translations params={params} />
    </Suspense>
  );
}

async function Translations({ params }: { params: Promise<{ id: string; lang: string }> }) {
  const [{ id, lang }, { ctx }, t, locale] = await Promise.all([params, requireSession(), getTranslations("Translations"), getLocale()]);
  const { restaurant, menus } = await getTranslationTree(ctx, id, lang).catch((e) => {
    if (e instanceof DomainError && (e.code === "NOT_FOUND" || e.code === "INVALID_LOCALE")) notFound();
    throw e;
  });
  const languageName = (code: string) => new Intl.DisplayNames([locale], { type: "language" }).of(code) ?? code;

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">{t("title", { language: languageName(lang) })}</h1>
        <Link href={`/dashboard/restaurants/${restaurant.id}`} className="text-sm underline">← {t("back")}</Link>
      </div>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">{t("intro", { language: languageName(restaurant.defaultLocale) })}</p>

      {menus.map((menu) => (
        <ActionForm
          key={menu.id}
          action={saveTranslationAction.bind(null, locale, restaurant.id, menu.id, lang)}
          submit={t("save")}
          saved={t("saved")}
          className="flex flex-col gap-4 rounded-md border border-zinc-200 p-4 dark:border-zinc-800"
        >
          <Row original={menu.original.name} name="name" value={menu.translation?.name} lang={lang} big />
          {menu.sections.map((section) => (
            <div key={section.id} className="flex flex-col gap-3 border-l-2 border-zinc-200 pl-4 dark:border-zinc-800">
              <Row original={section.original.name} name={`section:${section.id}:name`} value={section.translation?.name} lang={lang} />
              {section.original.description && (
                <Row original={section.original.description} name={`section:${section.id}:description`} value={section.translation?.description} lang={lang} />
              )}
              {section.items.map((item) => (
                <div key={item.id} className="flex flex-col gap-2 rounded-md bg-zinc-50 p-3 dark:bg-zinc-900">
                  <Row original={item.original.name} name={`item:${item.id}:name`} value={item.translation?.name} lang={lang} />
                  {item.original.description && (
                    <Row original={item.original.description} name={`item:${item.id}:description`} value={item.translation?.description} lang={lang} />
                  )}
                  {item.prices
                    .filter((p) => p.originalLabel)
                    .map((p) => (
                      <Row key={p.id} original={p.originalLabel} name={`price:${p.id}:label`} value={p.translatedLabel} lang={lang} />
                    ))}
                </div>
              ))}
            </div>
          ))}
        </ActionForm>
      ))}
    </>
  );
}

// The default-language text above an input for the translation; an empty input is "missing".
function Row({ original, name, value, lang, big }: { original: string | null; name: string; value?: string | null; lang: string; big?: boolean }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className={`text-zinc-500 ${big ? "font-semibold" : ""}`}>{original}</span>
      <input name={name} defaultValue={value ?? ""} lang={lang} className={`${inputClass} ${value ? "" : "border-amber-400"}`} />
    </label>
  );
}
