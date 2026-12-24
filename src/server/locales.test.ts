import { describe, expect, test } from "../../test/fixtures";
import { z } from "zod";
import { addLocale, listLocales } from "./locales";

describe("locales", () => {
  test("lists the seeded launch languages", async ({ ctx }) => {
    expect(await listLocales(ctx)).toEqual([
      { code: "en", name: "English" },
      { code: "fr", name: "Français" },
    ]);
  });

  test("an added language becomes available", async ({ ctx }) => {
    await addLocale(ctx, { code: "de", name: "Deutsch" });
    expect(await listLocales(ctx)).toContainEqual({ code: "de", name: "Deutsch" });
  });

  test.for([
    { code: "english", name: "English" },
    { code: "DE", name: "Deutsch" },
    { code: "de", name: "" },
  ])("rejects invalid language %o", async (input, { ctx }) => {
    await expect(addLocale(ctx, input)).rejects.toThrow(z.ZodError);
  });

  // Relies on running after the addLocale test above (tests in a file run in order).
  test("each test starts from a clean database", async ({ ctx }) => {
    expect((await listLocales(ctx)).map((l) => l.code)).toEqual(["en", "fr"]);
  });
});
