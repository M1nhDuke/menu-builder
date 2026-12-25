import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/db";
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

  return (
    <div lang={menu.locale} className="mx-auto flex max-w-xl flex-col gap-8 px-5 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">{menu.name}</h1>
      {menu.menus.map((m, mi) => (
        <section key={mi} className="flex flex-col gap-6">
          {menu.menus.length > 1 && <h2 className="text-xl font-semibold">{m.name}</h2>}
          {m.sections.map((s, si) => (
            <div key={si} className="flex flex-col gap-3">
              <h3 className="border-b border-zinc-200 pb-1 text-lg font-semibold">{s.name}</h3>
              {s.description && <p className="text-sm text-zinc-600">{s.description}</p>}
              <ul className="flex flex-col gap-4">
                {s.items.map((item, ii) => (
                  <li key={ii} className="flex justify-between gap-4">
                    <div>
                      <p className="font-medium">{item.name}</p>
                      {item.description && <p className="text-sm text-zinc-600">{item.description}</p>}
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
    </div>
  );
}
