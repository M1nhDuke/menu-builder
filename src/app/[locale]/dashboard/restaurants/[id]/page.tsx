import { getLocale, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ActionForm, Input } from "@/components/action-form";
import { toPriceInput } from "@/lib/money";
import { getRestaurantForEditor } from "@/server/catalog";
import { DomainError } from "@/server/errors";
import { listLocales } from "@/server/locales";
import { requireSession } from "@/server/session";
import * as actions from "../actions";
import { RestaurantForm } from "../restaurant-form";

export default function RestaurantPage({ params }: PageProps<"/[locale]/dashboard/restaurants/[id]">) {
  return (
    <Suspense>
      <RestaurantEditor params={params} />
    </Suspense>
  );
}

async function RestaurantEditor({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, { ctx, active }, t, locale] = await Promise.all([params, requireSession(), getTranslations("Catalog"), getLocale()]);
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
        <a href={`/m/${restaurant.slug}`} target="_blank" className="text-sm underline">{t("viewPublic")} ↗</a>
      </div>

      {active.role === "owner" && (
      <details className="rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
        <summary className="cursor-pointer font-semibold">{t("settings")}</summary>
        <div className="mt-4">
          <RestaurantForm
            action={actions.updateRestaurantAction.bind(null, locale, rid)}
            locales={locales}
            submit={t("save")}
            saved={t("saved")}
            defaults={restaurant}
          />
        </div>
      </details>
      )}

      <section className="flex flex-col gap-6">
        <h2 className="text-xl font-semibold">{t("menus")}</h2>
        {restaurant.menus.map((menu) => (
          <div key={menu.id} className="flex flex-col gap-4 rounded-md border border-zinc-200 p-4 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold">{menu.name}</h3>
              <ActionForm action={actions.deleteMenuAction.bind(null, locale, rid, menu.id)} submit={t("delete")} variant="danger" />
            </div>

            {menu.sections.map((section) => (
              <div key={section.id} className="flex flex-col gap-3 border-l-2 border-zinc-200 pl-4 dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold">{section.name}</h4>
                  <ActionForm action={actions.deleteSectionAction.bind(null, locale, rid, section.id)} submit={t("delete")} variant="danger" />
                </div>
                {section.items.map((item) => (
                  <div key={item.id} className="flex flex-wrap items-end gap-3">
                    <ActionForm action={actions.updateItemAction.bind(null, locale, rid, item.id)} submit={t("save")} saved={t("saved")}>
                      <Input label={t("itemName")} name="name" required defaultValue={item.name} />
                      <Input label={t("description")} name="description" defaultValue={item.description ?? ""} />
                      <Input label={`${t("price")} (${restaurant.currency})`} name="price" required inputMode="decimal" size={7} defaultValue={toPriceInput(item.prices[0]?.amount ?? 0, restaurant.currency)} />
                    </ActionForm>
                    <ActionForm action={actions.deleteItemAction.bind(null, locale, rid, item.id)} submit={t("delete")} variant="danger" />
                  </div>
                ))}
                <ActionForm action={actions.createItemAction.bind(null, locale, rid, section.id)} submit={t("addItem")}>
                  <Input label={t("itemName")} name="name" required />
                  <Input label={t("description")} name="description" />
                  <Input label={`${t("price")} (${restaurant.currency})`} name="price" required inputMode="decimal" size={7} />
                </ActionForm>
              </div>
            ))}

            <ActionForm action={actions.createSectionAction.bind(null, locale, rid, menu.id)} submit={t("addSection")}>
              <Input label={t("sectionName")} name="name" required />
            </ActionForm>
          </div>
        ))}

        <ActionForm action={actions.createMenuAction.bind(null, locale, rid)} submit={t("addMenu")}>
          <Input label={t("menuName")} name="name" required />
        </ActionForm>
      </section>
    </>
  );
}
