import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Input } from "@/components/action-form";
import { SortableList } from "@/components/sortable-list";
import { Link } from "@/i18n/navigation";
import { formatPrice, toPriceInput } from "@/lib/money";
import { getRestaurantForEditor } from "@/server/catalog";
import { DomainError } from "@/server/errors";
import { listLocales } from "@/server/locales";
import { requireSession } from "@/server/session";
import * as actions from "../actions";
import { RestaurantForm } from "../restaurant-form";
import { BrandingForm } from "./branding-form";
import { updateBrandingAction } from "./branding-actions";
import { ImageUpload } from "./image-upload";
import { ItemForm } from "./item-form";
import { setLocalesAction } from "./translations/actions";

export default function RestaurantPage({ params }: PageProps<"/[locale]/dashboard/restaurants/[id]">) {
  return (
    <Suspense>
      <RestaurantEditor params={params} />
    </Suspense>
  );
}

async function RestaurantEditor({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { ctx, active }, t, tb, locale] = await Promise.all([
    params,
    requireSession(),
    getTranslations("Catalog"),
    getTranslations("Branding"),
    getLocale(),
  ]);
  const restaurant = await getRestaurantForEditor(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const locales = await listLocales(ctx);
  const rid = restaurant.id;

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">{restaurant.name}</h1>
        <div className="flex gap-4 text-sm">
          <Link href={`/dashboard/restaurants/${rid}/qr`} className="underline">{t("qrCodes")}</Link>
          <Link href={`/dashboard/restaurants/${rid}/analytics`} className="underline">{t("analytics")}</Link>
          <a href={`/m/${restaurant.slug}`} target="_blank" className="underline">{t("viewPublic")} ↗</a>
        </div>
      </div>

      {active.role === "owner" && (
      <details className="rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
        <summary className="cursor-pointer font-semibold">{t("settings")}</summary>
        <div className="mt-4">
          <RestaurantForm
            timeZones={Intl.supportedValuesOf("timeZone")}
            action={actions.updateRestaurantAction.bind(null, locale, rid)}
            locales={locales}
            submit={t("save")}
            saved={t("saved")}
            defaults={restaurant}
          />
          <ActionForm action={setLocalesAction.bind(null, locale, rid)} submit={t("save")} saved={t("saved")} className="mt-6 flex flex-col gap-2">
            <p className="font-medium">{t("languages")}</p>
            <p className="text-sm text-zinc-500">{t("languagesHint")}</p>
            <div className="flex flex-wrap gap-4">
              {locales.map((l) => (
                <label key={l.code} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="locales"
                    value={l.code}
                    defaultChecked={restaurant.enabledLocales.includes(l.code)}
                    disabled={l.code === restaurant.defaultLocale}
                  />
                  {l.name}
                </label>
              ))}
            </div>
          </ActionForm>
        </div>
      </details>
      )}

      <details className="rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
        <summary className="cursor-pointer font-semibold">{tb("title")}</summary>
        <div className="mt-4 flex flex-col gap-6">
          <div className="flex flex-wrap gap-8">
            <ImageUpload locale={locale} restaurantId={rid} target={{ kind: "logo", restaurantId: rid }} currentUrl={restaurant.logoUrl} label={tb("logo")} />
            <ImageUpload
              locale={locale}
              restaurantId={rid}
              target={{ kind: "cover", restaurantId: rid }}
              currentUrl={restaurant.coverUrl}
              label={tb("cover")}
              aspect="aspect-[2/1]"
            />
          </div>
          <BrandingForm
            action={updateBrandingAction.bind(null, locale, rid)}
            defaults={{
              accentColor: restaurant.accentColor,
              phone: restaurant.phone ?? "",
              email: restaurant.email ?? "",
              address: restaurant.address ?? "",
              website: restaurant.website ?? "",
              hours: restaurant.hours ?? "",
            }}
          />
        </div>
      </details>

      <section className="flex flex-col gap-6">
        <h2 className="text-xl font-semibold">{t("menus")}</h2>
        <SortableList
          handleLabel={t("dragHandle")}
          onReorder={actions.reorderMenusAction.bind(null, locale, rid)}
          items={restaurant.menus.map((menu) => ({
            id: menu.id,
            content: (
              <div className="flex flex-col gap-4 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <div className="flex flex-wrap items-baseline gap-3">
                    <h3 className="text-lg font-semibold">{menu.name}</h3>
                    {Object.entries(menu.missing).map(([code, count]) => (
                      <Link
                        key={code}
                        href={`/dashboard/restaurants/${rid}/translations/${code}`}
                        className={`rounded-full px-2 py-0.5 text-xs ${count ? "bg-amber-100 text-amber-900" : "bg-green-100 text-green-900"}`}
                      >
                        {count ? t("toTranslate", { language: code.toUpperCase(), count }) : t("translated", { language: code.toUpperCase() })}
                      </Link>
                    ))}
                  </div>
                  <ActionForm action={actions.deleteMenuAction.bind(null, locale, rid, menu.id)} submit={t("delete")} variant="danger" />
                </div>

                <SortableList
                  handleLabel={t("dragHandle")}
                  onReorder={actions.reorderSectionsAction.bind(null, locale, rid, menu.id)}
                  items={menu.sections.map((section) => ({
                    id: section.id,
                    content: (
                      <div className="flex flex-col gap-3 border-l-2 border-zinc-200 pl-4 dark:border-zinc-800">
                        <div className="flex items-center justify-between">
                          <h4 className="font-semibold">{section.name}</h4>
                          <ActionForm action={actions.deleteSectionAction.bind(null, locale, rid, section.id)} submit={t("delete")} variant="danger" />
                        </div>
                        <SortableList
                          handleLabel={t("dragHandle")}
                          onReorder={actions.reorderItemsAction.bind(null, locale, rid, section.id)}
                          items={section.items.map((item) => ({
                            id: item.id,
                            content: (
                              <details className="rounded-md border border-zinc-200 dark:border-zinc-800">
                                <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2 p-3">
                                  <span className={item.status === "hidden" ? "text-zinc-400 line-through" : ""}>{item.name}</span>
                                  <span className="text-sm text-zinc-500">
                                    {item.status === "sold_out" && `${t("soldOut")} · `}
                                    {item.prices.map((p) => formatPrice(p.amount, restaurant.currency, locale)).join(" / ")}
                                  </span>
                                </summary>
                                <div className="flex flex-col gap-2 p-3 pt-0">
                                  <ImageUpload
                                    locale={locale}
                                    restaurantId={rid}
                                    target={{ kind: "photo", itemId: item.id }}
                                    currentUrl={item.photoUrl}
                                    label={tb("photo")}
                                  />
                                  <ItemForm
                                    action={actions.updateItemAction.bind(null, locale, rid, item.id)}
                                    submit={t("save")}
                                    saved={t("saved")}
                                    currency={restaurant.currency}
                                    defaults={{
                                      name: item.name,
                                      description: item.description ?? "",
                                      status: item.status,
                                      allergens: item.allergens,
                                      dietary: item.dietary,
                                      prices: item.prices.map((p) => ({ label: p.label ?? "", price: toPriceInput(p.amount, restaurant.currency) })),
                                    }}
                                  />
                                  <ActionForm action={actions.deleteItemAction.bind(null, locale, rid, item.id)} submit={t("delete")} variant="danger" />
                                </div>
                              </details>
                            ),
                          }))}
                        />
                        <details>
                          <summary className="cursor-pointer text-sm font-medium">{t("addItem")}</summary>
                          <div className="pt-2">
                            <ItemForm action={actions.createItemAction.bind(null, locale, rid, section.id)} submit={t("addItem")} currency={restaurant.currency} />
                          </div>
                        </details>
                      </div>
                    ),
                  }))}
                />

                <ActionForm action={actions.createSectionAction.bind(null, locale, rid, menu.id)} submit={t("addSection")}>
                  <Input label={t("sectionName")} name="name" required />
                </ActionForm>
              </div>
            ),
          }))}
        />

        <ActionForm action={actions.createMenuAction.bind(null, locale, rid)} submit={t("addMenu")}>
          <Input label={t("menuName")} name="name" required />
        </ActionForm>
      </section>
    </>
  );
}
