import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { listRestaurants } from "@/server/catalog";
import { listLocales } from "@/server/locales";
import { requireSession } from "@/server/session";
import { RestaurantForm } from "./restaurants/restaurant-form";
import { createRestaurantAction } from "./restaurants/actions";

export default function DashboardPage() {
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const { ctx, user, active } = await requireSession();
  const [t, tc, restaurants, locales, locale] = await Promise.all([
    getTranslations("Dashboard"),
    getTranslations("Catalog"),
    listRestaurants(ctx),
    listLocales(ctx),
    getLocale(),
  ]);

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">{t("welcome", { name: user.name })}</h1>
        <p className="text-zinc-600 dark:text-zinc-400">{t("organization", { name: active.name })}</p>
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">{tc("restaurants")}</h2>
        {restaurants.length === 0 ? (
          <p className="text-sm text-zinc-500">{tc("noRestaurants")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {restaurants.map((r) => (
              <li key={r.id}>
                <Link href={`/dashboard/restaurants/${r.id}`} className="underline">{r.name}</Link>{" "}
                <span className="text-sm text-zinc-500">/m/{r.slug}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {active.role === "owner" && (
      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">{tc("newRestaurant")}</h2>
        <RestaurantForm
          action={createRestaurantAction.bind(null, locale)}
          locales={locales}
          timeZones={Intl.supportedValuesOf("timeZone")}
          submit={tc("create")}
          defaults={{ currency: "EUR", defaultLocale: locale }}
        />
      </section>
      )}
    </>
  );
}
