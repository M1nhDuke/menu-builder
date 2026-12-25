import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { getTranslations } from "next-intl/server";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { textColorOn } from "@/lib/color";
import { ICONS } from "@/lib/dietary";
import { MenuTabs } from "./menu-tabs";
import { formatPrice } from "@/lib/money";
import { restaurantTag, slugTag } from "@/server/cache";
import { getPublicMenu } from "@/server/catalog";
import { getMenuLocales } from "@/server/translations";
import { LanguageSwitcher } from "./language-switcher";

// The languages a restaurant offers, cached like the menu (an unknown slug caches as null).
export async function menuLocales(slug: string) {
  "use cache";
  cacheLife("max");
  const locales = await getMenuLocales({ db, actor: null }, slug);
  cacheTag(locales ? restaurantTag(locales.id) : slugTag(slug.toLowerCase()));
  return locales;
}

// Cached per slug and language until the owner saves: every write expires the restaurant's tag.
// Callers pass an already-resolved language, so arbitrary URLs cannot fill the cache.
export async function PublicMenu({ slug, locale }: { slug: string; locale?: string }) {
  "use cache";
  cacheLife("max");
  const menu = await getPublicMenu({ db, actor: null }, slug, locale);
  cacheTag(menu ? restaurantTag(menu.id) : slugTag(slug.toLowerCase()));
  if (!menu) notFound();
  const [tAllergens, tDietary, tCatalog, t] = await Promise.all([
    getTranslations({ locale: menu.locale, namespace: "Allergens" }),
    getTranslations({ locale: menu.locale, namespace: "Dietary" }),
    getTranslations({ locale: menu.locale, namespace: "Catalog" }),
    getTranslations({ locale: menu.locale, namespace: "PublicMenu" }),
  ]);
  const { contact } = menu;
  const accent = menu.accentColor ? ({ "--accent": menu.accentColor, "--accent-text": textColorOn(menu.accentColor) } as CSSProperties) : undefined;

  return (
    <div lang={menu.locale} style={accent} className="mx-auto flex max-w-xl flex-col gap-8 px-5 py-8">
      <header className="flex flex-col gap-4">
        {menu.coverUrl && (
          <div className="relative -mx-5 -mt-8 aspect-[5/2] overflow-hidden sm:mx-0 sm:mt-0 sm:rounded-lg">
            <Image src={menu.coverUrl} alt="" fill unoptimized priority sizes="(min-width: 640px) 576px, 100vw" className="object-cover" />
          </div>
        )}
        <div className="flex items-center gap-4">
          {menu.logoUrl && (
            <div className="relative size-16 shrink-0 overflow-hidden rounded-full border border-zinc-200 bg-white">
              <Image src={menu.logoUrl} alt="" fill unoptimized sizes="64px" className="object-contain" />
            </div>
          )}
          <h1 className="text-3xl font-semibold tracking-tight">{menu.name}</h1>
        </div>
        {menu.locales.length > 1 && <LanguageSwitcher slug={slug.toLowerCase()} current={menu.locale} locales={menu.locales} label={t("language")} />}
      </header>
      <MenuTabs menus={menu.menus.map(({ id, name }) => ({ id, name }))}>
      {menu.menus.map((m) => (
        <section key={m.id} id={`menu-${m.id}`} data-menu={m.id} className="flex flex-col gap-6">
          {m.sections.map((s, si) => (
            <div key={si} className="flex flex-col gap-3">
              <h3 className="border-b-2 border-[var(--accent,#e4e4e7)] pb-1 text-lg font-semibold">{s.name}</h3>
              {s.description && <p className="text-sm text-zinc-600">{s.description}</p>}
              <ul className="flex flex-col gap-4">
                {s.items.map((item, ii) => (
                  <li key={ii} className={`flex gap-4 ${item.soldOut ? "opacity-60" : ""}`}>
                    {item.photoUrl && (
                      <div className="relative size-20 shrink-0 overflow-hidden rounded-md bg-zinc-100 sm:size-24">
                        <Image src={item.photoUrl} alt="" fill unoptimized sizes="96px" className="object-cover" />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col gap-1">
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

      {Object.values(contact).some(Boolean) && (
        <footer className="flex flex-col gap-2 border-t border-zinc-200 pt-6 text-sm text-zinc-700">
          <h2 className="font-semibold">{t("contact")}</h2>
          {contact.hours && <p className="whitespace-pre-line">{contact.hours}</p>}
          {contact.address && <p>{contact.address}</p>}
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            {contact.phone && <a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`} className="underline">{contact.phone}</a>}
            {contact.email && <a href={`mailto:${contact.email}`} className="underline">{contact.email}</a>}
            {contact.website && (
              <a href={contact.website} rel="noopener nofollow" target="_blank" className="underline">
                {t("website")}
              </a>
            )}
          </p>
        </footer>
      )}

      {menu.showBadge && (
        <p className="text-center text-xs text-zinc-500">
          <Link href="/" className="underline">{t("poweredBy")}</Link>
        </p>
      )}
    </div>
  );
}
