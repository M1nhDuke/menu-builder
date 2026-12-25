import { z } from "zod";
import { createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import { attachImage, removeImage, requestImageUpload, updateBranding, type ImageTarget } from "./branding";
import { createItem, createMenu, createRestaurant, createSection, deleteItem, deleteMenu, getPublicMenu } from "./catalog";
import type { Ctx } from "./context";
import { describeObject } from "./storage";

const bistro = { name: "Le Bistro", slug: "le-bistro", currency: "EUR", defaultLocale: "fr" };
// Smallest valid files: what matters is the signature bytes the server checks.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);
const HTML = new TextEncoder().encode("<script>alert(1)</script>");

// What the browser does: ask for a signed URL, PUT the bytes, then confirm.
async function upload(ctx: Ctx, target: ImageTarget, bytes = PNG, contentType = "image/png") {
  const { key, url } = await requestImageUpload(ctx, target, { contentType, size: bytes.length });
  const res = await fetch(url, { method: "PUT", body: bytes, headers: { "content-type": contentType } });
  expect(res.ok).toBe(true);
  return key;
}

async function restaurantWithItem(ctx: Ctx) {
  const owner = await createTestOwner(ctx);
  const restaurantId = await createRestaurant(owner.ctx, bistro);
  const menuId = await createMenu(owner.ctx, { restaurantId, name: "Carte" });
  const sectionId = await createSection(owner.ctx, { menuId, name: "Plats" });
  const itemId = await createItem(owner.ctx, { sectionId, name: "Steak frites", prices: [{ price: "19" }] });
  return { owner, restaurantId, menuId, itemId };
}

describe("branding and photos", () => {
  test("uploaded logo, cover and dish photo show on the public menu", async ({ ctx }) => {
    const { owner, restaurantId, itemId } = await restaurantWithItem(ctx);
    const logo = await upload(owner.ctx, { kind: "logo", restaurantId });
    await attachImage(owner.ctx, { kind: "logo", restaurantId }, logo);
    const cover = await upload(owner.ctx, { kind: "cover", restaurantId });
    await attachImage(owner.ctx, { kind: "cover", restaurantId }, cover);
    const photo = await upload(owner.ctx, { kind: "photo", itemId });
    await attachImage(owner.ctx, { kind: "photo", itemId }, photo);

    const menu = (await getPublicMenu(ctx, "le-bistro"))!;
    expect(menu.logoUrl).toBe(`${process.env.S3_PUBLIC_URL}/${logo}`);
    expect(menu.coverUrl).toBe(`${process.env.S3_PUBLIC_URL}/${cover}`);
    expect(menu.menus[0].sections[0].items[0].photoUrl).toBe(`${process.env.S3_PUBLIC_URL}/${photo}`);
  });

  test("replacing or removing an image deletes the old object", async ({ ctx }) => {
    const { owner, restaurantId } = await restaurantWithItem(ctx);
    const target = { kind: "logo", restaurantId } as const;
    const first = await upload(owner.ctx, target);
    await attachImage(owner.ctx, target, first);
    const second = await upload(owner.ctx, target);
    await attachImage(owner.ctx, target, second);

    expect(await describeObject(first)).toBeNull();
    expect(await describeObject(second)).not.toBeNull();

    await removeImage(owner.ctx, target);
    expect(await describeObject(second)).toBeNull();
    expect((await getPublicMenu(ctx, "le-bistro"))!.logoUrl).toBeNull();
  });

  test("deleting an item or a menu deletes its dish photos", async ({ ctx }) => {
    const { owner, menuId, itemId } = await restaurantWithItem(ctx);
    const photo = await upload(owner.ctx, { kind: "photo", itemId });
    await attachImage(owner.ctx, { kind: "photo", itemId }, photo);
    await deleteItem(owner.ctx, itemId);
    expect(await describeObject(photo)).toBeNull();

    const desserts = await createSection(owner.ctx, { menuId, name: "Desserts" });
    const other = await createItem(owner.ctx, { sectionId: desserts, name: "Tarte", prices: [{ price: "7" }] });
    const tartePhoto = await upload(owner.ctx, { kind: "photo", itemId: other });
    await attachImage(owner.ctx, { kind: "photo", itemId: other }, tartePhoto);
    await deleteMenu(owner.ctx, menuId);
    expect(await describeObject(tartePhoto)).toBeNull();
  });

  test.for([
    { contentType: "image/svg+xml", size: 100 },
    { contentType: "text/html", size: 100 },
    { contentType: "image/png", size: 5 * 1024 * 1024 + 1 },
    { contentType: "image/png", size: 0 },
  ])("refuses to sign uploads that are not images up to 5 MB: %o", async (file, { ctx }) => {
    const { owner, restaurantId } = await restaurantWithItem(ctx);
    await expect(requestImageUpload(owner.ctx, { kind: "logo", restaurantId }, file)).rejects.toMatchObject({ code: "INVALID_IMAGE" });
  });

  test("an upload whose bytes are not an image is refused and deleted", async ({ ctx }) => {
    const { owner, restaurantId } = await restaurantWithItem(ctx);
    const key = await upload(owner.ctx, { kind: "logo", restaurantId }, HTML, "image/png");

    await expect(attachImage(owner.ctx, { kind: "logo", restaurantId }, key)).rejects.toMatchObject({ code: "INVALID_IMAGE" });
    expect(await describeObject(key)).toBeNull();
  });

  test("only keys issued for that exact target can be attached", async ({ ctx }) => {
    const { owner, restaurantId, itemId } = await restaurantWithItem(ctx);
    const photo = await upload(owner.ctx, { kind: "photo", itemId });
    const other = await createTestOwner(ctx);
    const otherId = await createRestaurant(other.ctx, { ...bistro, slug: "autre" });

    await expect(attachImage(owner.ctx, { kind: "logo", restaurantId }, photo)).rejects.toMatchObject({ code: "INVALID_IMAGE" });
    await expect(attachImage(other.ctx, { kind: "logo", restaurantId: otherId }, photo)).rejects.toMatchObject({ code: "INVALID_IMAGE" });
    await expect(requestImageUpload(other.ctx, { kind: "logo", restaurantId }, { contentType: "image/png", size: 10 })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  test("accent color and contact details show on the public menu", async ({ ctx }) => {
    const { owner, restaurantId } = await restaurantWithItem(ctx);
    await updateBranding(owner.ctx, restaurantId, {
      accentColor: "#7C2D12",
      phone: "+33 1 23 45 67 89",
      email: "Bonjour@Bistro.fr",
      address: "1 rue de la Paix, Paris",
      website: "https://bistro.fr",
      hours: "Mar–Sam 12h–14h, 19h–22h",
    });

    expect((await getPublicMenu(ctx, "le-bistro"))!).toMatchObject({
      accentColor: "#7c2d12",
      contact: {
        phone: "+33 1 23 45 67 89",
        email: "bonjour@bistro.fr",
        address: "1 rue de la Paix, Paris",
        website: "https://bistro.fr",
        hours: "Mar–Sam 12h–14h, 19h–22h",
      },
    });

    await updateBranding(owner.ctx, restaurantId, { accentColor: "", phone: "  ", email: "", address: "", website: "", hours: "" });
    expect((await getPublicMenu(ctx, "le-bistro"))!).toMatchObject({ accentColor: null, contact: { phone: null, website: null } });
  });

  test.for([{ accentColor: "red" }, { website: "javascript:alert(1)" }, { email: "nope" }])("rejects invalid branding %o", async (bad, { ctx }) => {
    const { owner, restaurantId } = await restaurantWithItem(ctx);
    await expect(updateBranding(owner.ctx, restaurantId, bad)).rejects.toThrow(z.ZodError);
  });
});
