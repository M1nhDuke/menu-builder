import { defineRouting } from "next-intl/routing";

// Dashboard/UI languages: add here + a messages/<code>.json file.
// Menu content languages are separate: rows in the `locales` table.
export const routing = defineRouting({
  locales: ["en", "fr"],
  defaultLocale: "en",
});
