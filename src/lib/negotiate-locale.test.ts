import { expect, test } from "vitest";
import { negotiateLocale } from "./negotiate-locale";

const menu = { locales: ["fr", "en", "pt-BR"], defaultLocale: "fr" };

test.for([
  ["en-US,en;q=0.9", "en"],
  ["de-DE,de;q=0.9,en;q=0.5", "en"], // first enabled one in preference order
  ["en;q=0.4,fr-CA;q=0.8", "fr"], // q-values beat order; region falls back to the language
  ["pt-BR", "pt-BR"],
  ["pt-PT,pt;q=0.9", "pt-BR"], // same language, other region
  ["de, *", "fr"], // nothing enabled matches → restaurant default
  ["en;q=0", "fr"], // q=0 means "not acceptable"
  ["", "fr"],
  [null, "fr"],
  ["!!garbage;;q=x", "fr"],
] as const)("Accept-Language %j → %s", ([header, expected]) => {
  expect(negotiateLocale(menu, header)).toBe(expected);
});
