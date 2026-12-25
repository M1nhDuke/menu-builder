import { notFound } from "next/navigation";
import { getRestaurantForEditor } from "@/server/catalog";
import { DomainError } from "@/server/errors";
import { listQrCodes } from "@/server/qr-codes";
import { qrSvg } from "@/server/qr-image";
import { requireSession } from "@/server/session";

// Shared by the QR list and the print page: the restaurant, its codes and their SVGs.
export async function loadQrCodes(id: string) {
  const { ctx } = await requireSession();
  const restaurant = await getRestaurantForEditor(ctx, id).catch((e) => {
    if (e instanceof DomainError && e.code === "NOT_FOUND") notFound();
    throw e;
  });
  const codes = await listQrCodes(ctx, restaurant.id);
  const menuName = new Map(restaurant.menus.map((m) => [m.id, m.name]));
  return {
    restaurant,
    codes: await Promise.all(
      codes.map(async (c) => ({ ...c, menuName: c.menuId ? menuName.get(c.menuId) : undefined, svg: await qrSvg(c.id, c.color) })),
    ),
  };
}
