import { revalidateTag } from "next/cache";
import { z } from "zod";
import { actingAs, createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import {
  createItem,
  deleteMenu,
  deleteSection,
  createMenu,
  createRestaurant,
  createSection,
  deleteItem,
  getPublicMenu,
  getRestaurantForEditor,
  listRestaurants,
  reorderItems,
  reorderMenus,
  reorderSections,
  updateItem,
  updateRestaurant,
} from "./catalog";
import { acceptInvitation, inviteMember } from "./team";

const bistro = { name: "Le Bistro", slug: "le-bistro", currency: "EUR", defaultLocale: "fr" };

describe("menu catalog", () => {
  test("an owner builds a menu that guests can read by slug", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);

    const restaurantId = await createRestaurant(owner.ctx, bistro);
    const menuId = await createMenu(owner.ctx, { restaurantId, name: "Carte" });
    const sectionId = await createSection(owner.ctx, { menuId, name: "Entrées" });
    await createItem(owner.ctx, { sectionId, name: "Soupe à l'oignon", description: "Gratinée", prices: [{ price: "8,50" }] });

    expect(await getPublicMenu(ctx, "le-bistro")).toMatchObject({
      name: "Le Bistro",
      currency: "EUR",
      locale: "fr",
      menus: [
        {
          id: menuId,
          name: "Carte",
          sections: [
            {
              name: "Entrées",
              description: null,
              items: [
                {
                  name: "Soupe à l'oignon",
                  description: "Gratinée",
                  soldOut: false,
                  allergens: [],
                  dietary: [],
                  prices: [{ amount: 850, label: null }],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(revalidateTag).toHaveBeenCalledWith(`restaurant:${restaurantId}`, { expire: 0 });
    expect(revalidateTag).toHaveBeenCalledWith("slug:le-bistro", { expire: 0 });
  });

  test("an unknown slug has no public menu", async ({ ctx }) => {
    expect(await getPublicMenu(ctx, "nope")).toBeNull();
  });

  async function restaurantWithItem(ctx: Parameters<typeof createTestOwner>[0], slug = "le-bistro") {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, { ...bistro, slug });
    const menuId = await createMenu(owner.ctx, { restaurantId, name: "Carte" });
    const sectionId = await createSection(owner.ctx, { menuId, name: "Plats" });
    const itemId = await createItem(owner.ctx, { sectionId, name: "Steak frites", prices: [{ price: "19" }] });
    return { owner, restaurantId, menuId, sectionId, itemId };
  }

  test("slugs are unique across all restaurants", async ({ ctx }) => {
    await restaurantWithItem(ctx);
    const other = await createTestOwner(ctx);
    await expect(createRestaurant(other.ctx, { ...bistro, slug: "Le-Bistro" })).rejects.toMatchObject({ code: "SLUG_TAKEN" });
  });

  test.for(["ab", "-bistro", "bistro-", "le bistro", "café"])("rejects slug %s", async (slug, { ctx }) => {
    const owner = await createTestOwner(ctx);
    await expect(createRestaurant(owner.ctx, { ...bistro, slug })).rejects.toThrow(z.ZodError);
  });

  test("rejects unknown currencies", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    await expect(createRestaurant(owner.ctx, { ...bistro, currency: "XXQ" })).rejects.toThrow(z.ZodError);
  });

  test("renaming the slug moves the public menu", async ({ ctx }) => {
    const { owner, restaurantId } = await restaurantWithItem(ctx);
    await updateRestaurant(owner.ctx, restaurantId, { ...bistro, slug: "chez-paul" });
    expect(await getPublicMenu(ctx, "le-bistro")).toBeNull();
    expect(await getPublicMenu(ctx, "chez-paul")).toMatchObject({ name: "Le Bistro" });
  });

  test("edits and deletions show on the public menu", async ({ ctx }) => {
    const { owner, sectionId, itemId } = await restaurantWithItem(ctx);
    await updateItem(owner.ctx, itemId, { name: "Steak frites maison", prices: [{ price: "21.00" }] });
    await createItem(owner.ctx, { sectionId, name: "Tartare", prices: [{ price: "18" }] });

    const items = async () => (await getPublicMenu(ctx, "le-bistro"))!.menus[0].sections[0].items;
    expect(await items()).toMatchObject([
      { name: "Steak frites maison", prices: [{ amount: 2100 }] },
      { name: "Tartare", prices: [{ amount: 1800 }] },
    ]);

    await deleteItem(owner.ctx, itemId);
    expect((await items()).map((i) => i.name)).toEqual(["Tartare"]);
  });

  test("editors manage menus but not restaurants", async ({ ctx }) => {
    const { owner, restaurantId, sectionId } = await restaurantWithItem(ctx);
    const editor = await createTestOwner(ctx);
    await acceptInvitation(editor.ctx, await inviteMember(owner.ctx, { email: editor.email, role: "editor", locale: "en" }));
    const editorCtx = actingAs(ctx, editor.id, owner.orgId);

    await createItem(editorCtx, { sectionId, name: "Crème brûlée", prices: [{ price: "7" }] });
    expect((await getPublicMenu(ctx, "le-bistro"))!.menus[0].sections[0].items).toHaveLength(2);

    await expect(createRestaurant(editorCtx, { ...bistro, slug: "editor-made" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updateRestaurant(editorCtx, restaurantId, { ...bistro, slug: "moved" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  test("prices are parsed with the restaurant's currency", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, { ...bistro, slug: "sushi-bar", currency: "JPY" });
    const sectionId = await createSection(owner.ctx, { menuId: await createMenu(owner.ctx, { restaurantId, name: "Menu" }), name: "Sushi" });

    await createItem(owner.ctx, { sectionId, name: "Maki", prices: [{ price: "1500" }] });
    expect((await getPublicMenu(ctx, "sushi-bar"))!.menus[0].sections[0].items[0].prices).toEqual([{ amount: 1500, label: null }]);
    await expect(createItem(owner.ctx, { sectionId, name: "Nigiri", prices: [{ price: "15.50" }] })).rejects.toMatchObject({ code: "INVALID_PRICE" });
    await expect(createItem(owner.ctx, { sectionId, name: "Nigiri", prices: [{ price: "abc" }] })).rejects.toMatchObject({ code: "INVALID_PRICE" });
  });

  test("the menu language must be a supported one", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    await expect(createRestaurant(owner.ctx, { ...bistro, defaultLocale: "xx" })).rejects.toMatchObject({ code: "INVALID_LOCALE" });
  });

  test("other organizations can neither see nor change a restaurant", async ({ ctx }) => {
    const { restaurantId, sectionId, itemId } = await restaurantWithItem(ctx);
    const outsider = await createTestOwner(ctx);

    expect(await listRestaurants(outsider.ctx)).toEqual([]);
    await expect(getRestaurantForEditor(outsider.ctx, restaurantId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateRestaurant(outsider.ctx, restaurantId, { ...bistro, slug: "stolen" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createItem(outsider.ctx, { sectionId, name: "x", prices: [{ price: "1" }] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateItem(outsider.ctx, itemId, { name: "x", prices: [{ price: "1" }] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteItem(outsider.ctx, itemId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("a user who is not a member of the acting organization is refused", async ({ ctx }) => {
    const { owner } = await restaurantWithItem(ctx);
    const stranger = await createTestOwner(ctx);
    await expect(listRestaurants(actingAs(ctx, stranger.id, owner.orgId))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  test("items show labelled price variants, allergens and dietary tags in order", async ({ ctx }) => {
    const { owner, itemId } = await restaurantWithItem(ctx);
    await updateItem(owner.ctx, itemId, {
      name: "Côtes du Rhône",
      status: "available",
      allergens: ["sulphites"],
      dietary: ["vegan"],
      prices: [
        { label: "Verre", price: "6" },
        { label: "Bouteille", price: "28,50" },
      ],
    });

    expect((await getPublicMenu(ctx, "le-bistro"))!.menus[0].sections[0].items[0]).toMatchObject({
      name: "Côtes du Rhône",
      allergens: ["sulphites"],
      dietary: ["vegan"],
      prices: [
        { label: "Verre", amount: 600 },
        { label: "Bouteille", amount: 2850 },
      ],
    });
  });

  test("hidden items never reach guests; sold-out items are marked", async ({ ctx }) => {
    const { owner, sectionId, itemId } = await restaurantWithItem(ctx);
    const soupId = await createItem(owner.ctx, { sectionId, name: "Soupe", prices: [{ price: "7" }] });
    await updateItem(owner.ctx, itemId, { name: "Steak frites", status: "hidden", prices: [{ price: "19" }] });
    await updateItem(owner.ctx, soupId, { name: "Soupe", status: "sold_out", prices: [{ price: "7" }] });

    expect((await getPublicMenu(ctx, "le-bistro"))!.menus[0].sections[0].items).toMatchObject([{ name: "Soupe", soldOut: true }]);
  });

  test.for([
    { allergens: ["gluten", "bacon"] },
    { dietary: ["keto"] },
    { prices: [] },
  ])("rejects invalid item details %o", async (details, { ctx }) => {
    const { owner, itemId } = await restaurantWithItem(ctx);
    await expect(updateItem(owner.ctx, itemId, { name: "x", prices: [{ price: "1" }], ...details } as never)).rejects.toThrow(z.ZodError);
  });

  test("an edit that leaves out status and tags keeps them", async ({ ctx }) => {
    const { owner, itemId } = await restaurantWithItem(ctx);
    await updateItem(owner.ctx, itemId, { name: "Steak", status: "sold_out", allergens: ["milk"], prices: [{ price: "19" }] });
    await updateItem(owner.ctx, itemId, { name: "Steak frites", prices: [{ price: "20" }] });

    expect((await getPublicMenu(ctx, "le-bistro"))!.menus[0].sections[0].items[0]).toMatchObject({
      name: "Steak frites",
      soldOut: true,
      allergens: ["milk"],
      prices: [{ amount: 2000 }],
    });
  });

  test("sections with nothing guests can order are left out", async ({ ctx }) => {
    const { owner, menuId, itemId } = await restaurantWithItem(ctx);
    await createSection(owner.ctx, { menuId, name: "Bientôt" });
    await updateItem(owner.ctx, itemId, { name: "Steak frites", status: "hidden", prices: [{ price: "19" }] });

    expect((await getPublicMenu(ctx, "le-bistro"))!.menus[0].sections).toEqual([]);
  });

  test("deleting a section or menu removes everything under it", async ({ ctx }) => {
    const { owner, restaurantId, menuId, sectionId } = await restaurantWithItem(ctx);
    const drinksId = await createMenu(owner.ctx, { restaurantId, name: "Boissons" });
    await createSection(owner.ctx, { menuId: drinksId, name: "Vins" });

    await deleteSection(owner.ctx, sectionId);
    expect((await getPublicMenu(ctx, "le-bistro"))!.menus[0].sections).toEqual([]);

    await deleteMenu(owner.ctx, menuId);
    expect((await getPublicMenu(ctx, "le-bistro"))!.menus.map((m) => m.name)).toEqual(["Boissons"]);
  });
});

describe("reordering", () => {
  async function bistroWith(ctx: Parameters<typeof createTestOwner>[0]) {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, bistro);
    const menuId = await createMenu(owner.ctx, { restaurantId, name: "Carte" });
    const sectionId = await createSection(owner.ctx, { menuId, name: "Plats" });
    const add = (name: string) => createItem(owner.ctx, { sectionId, name, prices: [{ price: "1" }] });
    const [a, b, c] = [await add("A"), await add("B"), await add("C")];
    return { owner, restaurantId, menuId, sectionId, items: { a, b, c } };
  }
  const publicMenu = async (ctx: Parameters<typeof createTestOwner>[0]) => (await getPublicMenu(ctx, "le-bistro"))!;

  test("items, sections and menus keep the order the owner drops them in", async ({ ctx }) => {
    const { owner, restaurantId, menuId, sectionId, items } = await bistroWith(ctx);
    const desserts = await createSection(owner.ctx, { menuId, name: "Desserts" });
    await createItem(owner.ctx, { sectionId: desserts, name: "Tarte", prices: [{ price: "7" }] });
    const drinks = await createMenu(owner.ctx, { restaurantId, name: "Boissons" });

    await reorderItems(owner.ctx, { sectionId, ids: [items.c, items.a, items.b] });
    await reorderSections(owner.ctx, { menuId, ids: [desserts, sectionId] });
    await reorderMenus(owner.ctx, { restaurantId, ids: [drinks, menuId] });

    const menu = await publicMenu(ctx);
    expect(menu.menus.map((m) => m.name)).toEqual(["Boissons", "Carte"]);
    expect(menu.menus[1].sections.map((s) => s.name)).toEqual(["Desserts", "Plats"]);
    expect(menu.menus[1].sections[1].items.map((i) => i.name)).toEqual(["C", "A", "B"]);
  });

  test("a new order must list exactly the current children", async ({ ctx }) => {
    const { owner, menuId, sectionId, items } = await bistroWith(ctx);
    const otherSection = await createSection(owner.ctx, { menuId, name: "Autres" });
    const stray = await createItem(owner.ctx, { sectionId: otherSection, name: "X", prices: [{ price: "1" }] });

    for (const ids of [[items.a, items.b], [items.a, items.b, items.c, stray], [items.a, items.a, items.b]]) {
      await expect(reorderItems(owner.ctx, { sectionId, ids })).rejects.toMatchObject({ code: "INVALID_ORDER" });
    }
  });

  test("another organization cannot reorder", async ({ ctx }) => {
    const { sectionId, items } = await bistroWith(ctx);
    const outsider = await createTestOwner(ctx);
    await expect(reorderItems(outsider.ctx, { sectionId, ids: [items.c, items.b, items.a] })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
