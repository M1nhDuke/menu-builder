import { describe, expect, test } from "vitest";
import { formatPrice, isCurrency, parsePrice, toPriceInput } from "./money";

describe("money", () => {
  test("parses typed prices into minor units without float errors", () => {
    expect(parsePrice("12.50", "EUR")).toBe(1250);
    expect(parsePrice("12,5", "EUR")).toBe(1250);
    expect(parsePrice("0.29", "EUR")).toBe(29); // 0.29 * 100 = 28.999… in floats
    expect(parsePrice(" 7 ", "USD")).toBe(700);
    expect(parsePrice("1500", "JPY")).toBe(1500); // yen has no minor unit
  });

  test("rejects malformed, negative or over-precise prices", () => {
    for (const bad of ["", "abc", "-3", "1.234", "1.2.3", "12.", "1e3"]) expect(parsePrice(bad, "EUR")).toBeNull();
    expect(parsePrice("10.5", "JPY")).toBeNull();
  });

  test("formats minor units in the menu's language", () => {
    expect(formatPrice(1250, "EUR", "fr")).toBe("12,50\u00a0€");
    expect(formatPrice(1250, "EUR", "en")).toBe("€12.50");
    expect(formatPrice(1500, "JPY", "en")).toBe("¥1,500");
  });

  test("turns minor units back into editable text", () => {
    expect(toPriceInput(1250, "EUR")).toBe("12.50");
    expect(toPriceInput(29, "EUR")).toBe("0.29");
    expect(toPriceInput(1500, "JPY")).toBe("1500");
  });

  test("knows ISO 4217 currencies", () => {
    expect(isCurrency("EUR")).toBe(true);
    expect(isCurrency("XXQ")).toBe(false);
  });
});
