import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { locale as rootLocale } from "next/root-params";
import { routing } from "./routing";

// Dashboard pages use the routing locales. Public menus ask for any menu language explicitly,
// and get its messages file if one exists (adding a language = a locales row + messages/<code>.json).
export default getRequestConfig(async ({ locale }) => {
  const requested = locale ?? (await rootLocale());
  if (requested && !hasLocale(routing.locales, requested) && /^[a-z]{2}(-[A-Z]{2})?$/.test(requested)) {
    const messages = await import(`../../messages/${requested}.json`).then((m) => m.default, () => null);
    if (messages) return { locale: requested, messages };
  }
  const resolved = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return { locale: resolved, messages: (await import(`../../messages/${resolved}.json`)).default };
});
