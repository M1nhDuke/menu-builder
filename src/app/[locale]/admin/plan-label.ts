import { getFormatter, getTranslations } from "next-intl/server";
import type { EffectivePlan } from "@/server/plans";

// "Pro · Pro trial until 3 March 2027", reusing the Plan page's wording.
export async function planLabel(effective: EffectivePlan) {
  const [t, format] = await Promise.all([getTranslations("Plan"), getFormatter()]);
  const until = effective.until ? format.dateTime(effective.until, { dateStyle: "medium" }) : null;
  const source = effective.source === "complimentary" && !until ? t("source.complimentaryForever") : t(`source.${effective.source}`, { until: until ?? "" });
  return `${t(`plans.${effective.plan}`)} · ${source}`;
}
