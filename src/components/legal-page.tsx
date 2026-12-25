import { getTranslations } from "next-intl/server";

// Placeholder legal text (messages Legal.*): the operator replaces it before launch.
export async function LegalPage({ doc }: { doc: "terms" | "privacy" }) {
  const t = await getTranslations(`Legal.${doc}`);
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      {(t.raw("paragraphs") as string[]).map((p) => (
        <p key={p} className="text-sm leading-6">{p}</p>
      ))}
    </main>
  );
}
