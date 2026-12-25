import { Suspense } from "react";
import { menuLocales, PublicMenu } from "../public-menu";

// The guest picked a language with the switcher; it stays in the URL.
export default function PublicMenuInLanguagePage({ params }: PageProps<"/m/[slug]/[lang]">) {
  return (
    <Suspense>
      <MenuInLanguage params={params} />
    </Suspense>
  );
}

async function MenuInLanguage({ params }: { params: Promise<{ slug: string; lang: string }> }) {
  const { slug, lang } = await params;
  const locales = await menuLocales(slug);
  // Only enabled languages reach the cached menu; anything else shows the default.
  return <PublicMenu slug={slug} locale={locales?.locales.includes(lang) ? lang : locales?.defaultLocale} />;
}
