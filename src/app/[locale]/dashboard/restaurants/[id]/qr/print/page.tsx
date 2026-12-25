import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Link } from "@/i18n/navigation";
import { loadQrCodes } from "../data";
import { PrintButton } from "./print-button";

// A4 sheet of table cards (2 × 3); the browser's "Save as PDF" makes the PDF.
export default function PrintPage({ params }: PageProps<"/[locale]/dashboard/restaurants/[id]/qr/print">) {
  return (
    <Suspense>
      <PrintCards params={params} />
    </Suspense>
  );
}

async function PrintCards({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, t] = await Promise.all([params, getTranslations("Qr")]);
  const { restaurant, codes } = await loadQrCodes(id);
  // Cards are read by guests, so they use the menu's language, not the owner's.
  const tGuest = await getTranslations({ locale: restaurant.defaultLocale, namespace: "Qr" });

  return (
    <>
      <style>{"@page { size: A4; margin: 10mm; }"}</style>
      <div className="flex items-center gap-4 print:hidden">
        <PrintButton label={t("print")} />
        <Link href={`/dashboard/restaurants/${restaurant.id}/qr`} className="text-sm underline">← {t("back")}</Link>
      </div>
      <div className="grid grid-cols-2 gap-[6mm] print:w-[190mm]">
        {codes.map((c) => (
          <div
            key={c.id}
            lang={restaurant.defaultLocale}
            className="flex h-[88mm] break-inside-avoid flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-400 p-4 text-center text-black"
          >
            <p className="text-lg font-semibold">{restaurant.name}</p>
            <div className="w-[50mm]" dangerouslySetInnerHTML={{ __html: c.svg }} />
            <p className="text-sm">{tGuest("scanToView")}</p>
            {c.label && <p className="text-base font-medium">{c.label}</p>}
          </div>
        ))}
      </div>
    </>
  );
}
