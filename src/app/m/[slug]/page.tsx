import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/db";
import { getTranslations } from "next-intl/server";
import { ICONS } from "@/lib/dietary";
import { MenuTabs } from "./menu-tabs";
import { formatPrice } from "@/lib/money";
import { restaurantTag, slugTag } from "@/server/cache";
import { getPublicMenu } from "@/server/catalog";

export default function PublicMenuPage({ params }: PageProps<"/m/[slug]">) {
  return (
    <Suspense>
      <PublicMenuForParams params={params} />
    </Suspense>
  );
}

async function PublicMenuForParams({ params }: { params: Promise<{ slug: string }> }) {
  return <PublicMenu slug={(await params).slug} />;
}

// Cached until the owner saves: every write expires the restaurant's tag.
async function PublicMenu({ slug }: { slug: string }) {
  "use cache";
  cacheLife("max");
  const menu = await getPublicMenu({ db, actor: null }, slug);
  cacheTag(menu ? restaurantTag(menu.id) : slugTag(slug.toLowerCase()));
  if (!menu) notFound();
  const [tAllergens, tDietary, tCatalog] = await Promise.all([
    getTranslations({ locale: menu.locale, namespace: "Allergens" }),
    getTranslations({ locale: menu.locale, namespace: "Dietary" }),
    getTranslations({ locale: menu.locale, namespace: "Catalog" }),
  ]);

  return (
    <div lang={menu.locale} className="mx-auto flex max-w-xl flex-col gap-8 px-5 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">{menu.name}</h1>
      <MenuTabs menus={menu.menus.map(({ id, name }) => ({ id, name }))}>
      {menu.menus.map((m) => (
        <section key={m.id} id={`menu-${m.id}`} data-menu={m.id} className="flex flex-col gap-6">
          {m.sections.map((s, si) => (
            <div key={si} className="flex flex-col gap-3">
              <h3 className="border-b border-zinc-200 pb-1 text-lg font-semibold">{s.name}</h3>
              {s.description && <p className="text-sm text-zinc-600">{s.description}</p>}
              <ul className="flex flex-col gap-4">
                {s.items.map((item, ii) => (
                  <li key={ii} className={`flex justify-between gap-4 ${item.soldOut ? "opacity-60" : ""}`}>
                    <div className="flex flex-col gap-1">
                      <p className="font-medium">
                        {item.name}
                        {item.soldOut && (
                          <span className="ml-2 rounded bg-zinc-200 px-1.5 py-0.5 text-xs font-semibold uppercase">{tCatalog("soldOut")}</span>
                        )}
                      </p>
                      {item.description && <p className="text-sm text-zinc-600">{item.description}</p>}
                      {(item.allergens.length > 0 || item.dietary.length > 0) && (
                        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-600">
                          {item.dietary.map((d) => (
                            <li key={d}>
                              <span aria-hidden>{ICONS[d]}</span> {tDietary(d)}
                            </li>
                          ))}
                          {item.allergens.map((a) => (
                            <li key={a}>
                              <span aria-hidden>{ICONS[a]}</span> {tAllergens(a)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <p className="whitespace-nowrap text-right">
                      {item.prices.map((p, pi) => (
                        <span key={pi} className="block">
                          {p.label && <span className="text-zinc-600">{p.label} </span>}
                          {formatPrice(p.amount, menu.currency, menu.locale)}
                        </span>
                      ))}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
      </MenuTabs>
    </div>
  );
}
