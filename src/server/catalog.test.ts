import { revalidateTag } from "next/cache";
import { z } from "zod";
import { actingAs, createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import {
  createItem,
  createMenu,
  createRestaurant,
  createSection,
  deleteItem,
  getPublicMenu,
  getRestaurantForEditor,
  listRestaurants,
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
    await createItem(owner.ctx, { sectionId, name: "Soupe à l'oignon", description: "Gratinée", price: "8,50" });

    expect(await getPublicMenu(ctx, "le-bistro")).toMatchObject({
      name: "Le Bistro",
      currency: "EUR",
      locale: "fr",
      menus: [
        {
          name: "Carte",
          sections: [
            {
              name: "Entrées",
              description: null,
              items: [{ name: "Soupe à l'oignon", description: "Gratinée", prices: [{ amount: 850, label: null }] }],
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
    const itemId = await createItem(owner.ctx, { sectionId, name: "Steak frites", price: "19" });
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
    await updateItem(owner.ctx, itemId, { name: "Steak frites maison", price: "21.00" });
    await createItem(owner.ctx, { sectionId, name: "Tartare", price: "18" });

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

    await createItem(editorCtx, { sectionId, name: "Crème brûlée", price: "7" });
    expect((await getPublicMenu(ctx, "le-bistro"))!.menus[0].sections[0].items).toHaveLength(2);

    await expect(createRestaurant(editorCtx, { ...bistro, slug: "editor-made" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updateRestaurant(editorCtx, restaurantId, { ...bistro, slug: "moved" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  test("prices are parsed with the restaurant's currency", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, { ...bistro, slug: "sushi-bar", currency: "JPY" });
    const sectionId = await createSection(owner.ctx, { menuId: await createMenu(owner.ctx, { restaurantId, name: "Menu" }), name: "Sushi" });

    await createItem(owner.ctx, { sectionId, name: "Maki", price: "1500" });
    expect((await getPublicMenu(ctx, "sushi-bar"))!.menus[0].sections[0].items[0].prices).toEqual([{ amount: 1500, label: null }]);
    await expect(createItem(owner.ctx, { sectionId, name: "Nigiri", price: "15.50" })).rejects.toMatchObject({ code: "INVALID_PRICE" });
    await expect(createItem(owner.ctx, { sectionId, name: "Nigiri", price: "abc" })).rejects.toMatchObject({ code: "INVALID_PRICE" });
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
    await expect(createItem(outsider.ctx, { sectionId, name: "x", price: "1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateItem(outsider.ctx, itemId, { name: "x", price: "1" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteItem(outsider.ctx, itemId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("a user who is not a member of the acting organization is refused", async ({ ctx }) => {
    const { owner } = await restaurantWithItem(ctx);
    const stranger = await createTestOwner(ctx);
    await expect(listRestaurants(actingAs(ctx, stranger.id, owner.orgId))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
