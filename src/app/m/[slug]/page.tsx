import { headers } from "next/headers";
import { Suspense } from "react";
import { negotiateLocale } from "@/lib/negotiate-locale";
import { menuLocales, PublicMenu } from "./public-menu";

// No language in the URL (e.g. a QR scan): pick from the browser's Accept-Language.
export default function PublicMenuPage({ params }: PageProps<"/m/[slug]">) {
  return (
    <Suspense>
      <NegotiatedMenu params={params} />
    </Suspense>
  );
}

async function NegotiatedMenu({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, requestHeaders] = await Promise.all([params, headers()]);
  const locales = await menuLocales(slug);
  return <PublicMenu slug={slug} locale={locales ? negotiateLocale(locales, requestHeaders.get("accept-language")) : undefined} />;
}
