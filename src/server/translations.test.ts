import { z } from "zod";
import { actingAs, createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import { createItem, createMenu, createRestaurant, createSection, getPublicMenu, getRestaurantForEditor, updateRestaurant } from "./catalog";
import type { Ctx } from "./context";
import { acceptInvitation, inviteMember } from "./team";
import { getMenuLocales, saveMenuTranslation, setRestaurantLocales } from "./translations";

const bistro = { name: "Le Bistro", slug: "le-bistro", currency: "EUR", defaultLocale: "fr" };

async function frenchMenu(ctx: Ctx) {
  const owner = await createTestOwner(ctx);
  const restaurantId = await createRestaurant(owner.ctx, bistro);
  const menuId = await createMenu(owner.ctx, { restaurantId, name: "Carte" });
  const sectionId = await createSection(owner.ctx, { menuId, name: "Plats", description: "Faits maison" });
  const soupId = await createItem(owner.ctx, { sectionId, name: "Soupe", description: "À l'oignon", prices: [{ price: "8" }] });
  const wineId = await createItem(owner.ctx, {
    sectionId,
    name: "Vin rouge",
    prices: [
      { label: "Verre", price: "6" },
      { label: "Bouteille", price: "28" },
    ],
  });
  const editor = await getRestaurantForEditor(owner.ctx, restaurantId);
  const [glassId, bottleId] = editor.menus[0].sections[0].items[1].prices.map((p) => p.id);
  return { owner, restaurantId, menuId, sectionId, soupId, wineId, glassId, bottleId };
}

describe("menu translations", () => {
  test("guests get an enabled language, and untranslated items fall back to the default", async ({ ctx }) => {
    const m = await frenchMenu(ctx);
    await setRestaurantLocales(m.owner.ctx, m.restaurantId, ["fr", "en"]);
    await saveMenuTranslation(m.owner.ctx, m.menuId, "en", {
      name: "Menu",
      sections: [{ id: m.sectionId, name: "Mains", description: "" }],
      items: [{ id: m.wineId, name: "Red wine", description: "" }],
      prices: [{ id: m.glassId, label: "Glass" }],
    });

    const menu = (await getPublicMenu(ctx, "le-bistro", "en"))!;
    expect(menu.locale).toBe("en");
    expect(menu.locales).toEqual([
      { code: "fr", name: "Français" },
      { code: "en", name: "English" },
    ]);
    expect(menu.menus[0]).toMatchObject({
      name: "Menu",
      sections: [
        {
          name: "Mains",
          description: "Faits maison", // untranslated description: guests still get the original
          items: [
            { name: "Soupe", description: "À l'oignon" }, // no English: whole item in French
            {
              name: "Red wine",
              prices: [
                { label: "Glass", amount: 600 },
                { label: "Bouteille", amount: 2800 }, // label not translated yet
              ],
            },
          ],
        },
      ],
    });
  });

  test("a language that is not enabled gets the default", async ({ ctx }) => {
    const m = await frenchMenu(ctx);
    expect((await getPublicMenu(ctx, "le-bistro", "en"))!.locale).toBe("fr");
    expect((await getPublicMenu(ctx, "le-bistro", "de"))!.locale).toBe("fr");
    expect((await getPublicMenu(ctx, "le-bistro"))!.menus[0].name).toBe("Carte");
    expect(await getMenuLocales(ctx, m.restaurantId)).toBeNull(); // looked up by slug, not id
  });

  test("clearing a translation falls back again", async ({ ctx }) => {
    const m = await frenchMenu(ctx);
    await setRestaurantLocales(m.owner.ctx, m.restaurantId, ["fr", "en"]);
    const english = { name: "Menu", sections: [], items: [{ id: m.soupId, name: "Onion soup", description: "" }], prices: [] };
    await saveMenuTranslation(m.owner.ctx, m.menuId, "en", english);
    await saveMenuTranslation(m.owner.ctx, m.menuId, "en", { ...english, name: "", items: [{ id: m.soupId, name: " ", description: "" }] });

    const menu = (await getPublicMenu(ctx, "le-bistro", "en"))!;
    expect(menu.menus[0].name).toBe("Carte");
    expect(menu.menus[0].sections[0].items[0].name).toBe("Soupe");
  });

  test("a translated description needs a translated name", async ({ ctx }) => {
    const m = await frenchMenu(ctx);
    await setRestaurantLocales(m.owner.ctx, m.restaurantId, ["fr", "en"]);
    await expect(
      saveMenuTranslation(m.owner.ctx, m.menuId, "en", { name: "", sections: [{ id: m.sectionId, name: "", description: "Home-made" }], items: [], prices: [] }),
    ).rejects.toThrow(z.ZodError);
  });

  test("the editor counts missing translations per menu and language", async ({ ctx }) => {
    const m = await frenchMenu(ctx);
    await setRestaurantLocales(m.owner.ctx, m.restaurantId, ["fr", "en"]);
    // To translate: menu, section name + description, 2 item names + 1 description, 2 price labels = 8.
    expect((await getRestaurantForEditor(m.owner.ctx, m.restaurantId)).menus[0].missing).toEqual({ en: 8 });

    await saveMenuTranslation(m.owner.ctx, m.menuId, "en", {
      name: "Menu",
      sections: [{ id: m.sectionId, name: "Mains", description: "Home-made" }],
      items: [{ id: m.soupId, name: "Onion soup", description: "" }],
      prices: [{ id: m.glassId, label: "Glass" }],
    });
    // Left: soup description, wine name, bottle label.
    expect((await getRestaurantForEditor(m.owner.ctx, m.restaurantId)).menus[0].missing).toEqual({ en: 3 });
  });

  test("translations are only for enabled, non-default languages and this menu's content", async ({ ctx }) => {
    const m = await frenchMenu(ctx);
    const other = await createMenu(m.owner.ctx, { restaurantId: m.restaurantId, name: "Boissons" });
    const blank = { name: "x", sections: [], items: [], prices: [] };

    await expect(saveMenuTranslation(m.owner.ctx, m.menuId, "en", blank)).rejects.toMatchObject({ code: "INVALID_LOCALE" });
    await expect(saveMenuTranslation(m.owner.ctx, m.menuId, "fr", blank)).rejects.toMatchObject({ code: "INVALID_LOCALE" });
    await setRestaurantLocales(m.owner.ctx, m.restaurantId, ["fr", "en"]);
    await expect(
      saveMenuTranslation(m.owner.ctx, other, "en", { ...blank, items: [{ id: m.soupId, name: "Soup", description: "" }] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(saveMenuTranslation((await createTestOwner(ctx)).ctx, m.menuId, "en", blank)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("enabled languages always include the default and must exist", async ({ ctx }) => {
    const m = await frenchMenu(ctx);
    await setRestaurantLocales(m.owner.ctx, m.restaurantId, ["en"]);
    expect((await getMenuLocales(ctx, "le-bistro"))!.locales).toEqual(["fr", "en"]);

    await expect(setRestaurantLocales(m.owner.ctx, m.restaurantId, ["fr", "xx"])).rejects.toMatchObject({ code: "INVALID_LOCALE" });

    await updateRestaurant(m.owner.ctx, m.restaurantId, { ...bistro, defaultLocale: "en" });
    await setRestaurantLocales(m.owner.ctx, m.restaurantId, []);
    expect((await getMenuLocales(ctx, "le-bistro"))!).toMatchObject({ defaultLocale: "en", locales: ["en"] });
  });

  test("only owners choose the languages", async ({ ctx }) => {
    const m = await frenchMenu(ctx);
    const editor = await createTestOwner(ctx);
    await acceptInvitation(editor.ctx, await inviteMember(m.owner.ctx, { email: editor.email, role: "editor", locale: "en" }));

    await expect(setRestaurantLocales(actingAs(ctx, editor.id, m.owner.orgId), m.restaurantId, ["fr", "en"])).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
