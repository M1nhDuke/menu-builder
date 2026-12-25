import { z } from "zod";
import { createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import { createMenu, createRestaurant, deleteMenu, updateRestaurant } from "./catalog";
import { createQrCode, deleteQrCode, listQrCodes, resolveQrCode } from "./qr-codes";

const bistro = { name: "Le Bistro", slug: "le-bistro", currency: "EUR", defaultLocale: "fr" };

describe("QR codes", () => {
  test("a printed code keeps resolving after the slug is renamed", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, bistro);
    const code = await createQrCode(owner.ctx, { restaurantId });

    expect(await resolveQrCode(ctx, code)).toBe("/m/le-bistro");
    await updateRestaurant(owner.ctx, restaurantId, { ...bistro, slug: "chez-marie" });
    expect(await resolveQrCode(ctx, code)).toBe("/m/chez-marie");
  });

  test("a code carries its table label and menu", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, bistro);
    const menuId = await createMenu(owner.ctx, { restaurantId, name: "Boissons" });
    const code = await createQrCode(owner.ctx, { restaurantId, label: "Table 4", menuId, color: "#7C2D12" });

    expect(await resolveQrCode(ctx, code)).toBe(`/m/le-bistro?table=Table+4#menu-${menuId}`);
    expect(await listQrCodes(owner.ctx, restaurantId)).toMatchObject([{ id: code, label: "Table 4", menuId, color: "#7c2d12" }]);
  });

  test("short codes are random, URL-safe and distinct", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, bistro);
    const codes = await Promise.all(Array.from({ length: 20 }, () => createQrCode(owner.ctx, { restaurantId })));

    expect(new Set(codes).size).toBe(20);
    for (const c of codes) expect(c).toMatch(/^[A-Za-z0-9]{10}$/);
  });

  test("unknown or deleted codes resolve to nothing", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, bistro);
    const code = await createQrCode(owner.ctx, { restaurantId });

    await deleteQrCode(owner.ctx, code);
    expect(await resolveQrCode(ctx, code)).toBeNull();
    expect(await resolveQrCode(ctx, "nope")).toBeNull();
  });

  test("a deleted menu falls back to the whole restaurant", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, bistro);
    const menuId = await createMenu(owner.ctx, { restaurantId, name: "Boissons" });
    const code = await createQrCode(owner.ctx, { restaurantId, menuId });

    await deleteMenu(owner.ctx, menuId);
    expect(await resolveQrCode(ctx, code)).toBe("/m/le-bistro");
  });

  test("codes belong to the restaurant's organization", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, bistro);
    const code = await createQrCode(owner.ctx, { restaurantId });
    const outsider = await createTestOwner(ctx);

    await expect(createQrCode(outsider.ctx, { restaurantId })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(listQrCodes(outsider.ctx, restaurantId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteQrCode(outsider.ctx, code)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("rejects a menu from another restaurant and bad colors", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, bistro);
    const otherId = await createRestaurant(owner.ctx, { ...bistro, slug: "autre" });
    const foreignMenu = await createMenu(owner.ctx, { restaurantId: otherId, name: "X" });

    await expect(createQrCode(owner.ctx, { restaurantId, menuId: foreignMenu })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createQrCode(owner.ctx, { restaurantId, color: "red" })).rejects.toThrow(z.ZodError);
  });
});
