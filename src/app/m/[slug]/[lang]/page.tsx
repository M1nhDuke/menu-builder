import { redirect } from "next/navigation";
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
  // Only enabled languages reach the cached menu; the URL never names a language the page isn't in.
  if (locales && !locales.locales.includes(lang)) redirect(`/m/${slug}`);
  return <PublicMenu slug={slug} locale={lang} />;
}
