import { eq } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { vi } from "vitest";
import { items } from "@/db/schema";
import { actingAs, createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import { attachImage, requestImageUpload } from "./branding";
import { createItem, createMenu, createRestaurant, createSection, getPublicMenu, updateItem, updateRestaurant } from "./catalog";
import type { Ctx } from "./context";
import { getPlanUsage, grantComplimentaryPlan, refreshExpiredPlans, resolveEffectivePlan } from "./plans";
import { getScanStats } from "./scans";
import { acceptInvitation, inviteMember } from "./team";
import { getMenuLocales, setRestaurantLocales } from "./translations";

const restaurant = (slug: string) => ({ name: slug, slug, currency: "EUR", defaultLocale: "fr" });
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);
const dish = (sectionId: string, name = "Plat") => ({ sectionId, name, prices: [{ price: "10" }] });

async function freeBistro(ctx: Ctx) {
  const owner = await createTestOwner(ctx, { plan: "free" });
  const restaurantId = await createRestaurant(owner.ctx, restaurant("le-bistro"));
  const menuId = await createMenu(owner.ctx, { restaurantId, name: "Carte" });
  const sectionId = await createSection(owner.ctx, { menuId, name: "Plats" });
  return { owner, restaurantId, menuId, sectionId };
}

describe("effective plan", () => {
  const now = new Date("2026-06-01T12:00:00Z");
  const later = new Date("2026-07-01T00:00:00Z");
  const earlier = new Date("2026-05-01T00:00:00Z");
  const none = { plan: null, status: null, trialEndsAt: null, complimentaryPlan: null, complimentaryEndsAt: null };

  test.for([
    ["no subscription at all", null, { plan: "free", source: "free" }],
    ["nothing applies", none, { plan: "free", source: "free" }],
    ["paid and active", { ...none, plan: "business", status: "active" }, { plan: "business", source: "subscription" }],
    ["paid, payment being retried", { ...none, plan: "pro", status: "past_due" }, { plan: "pro", source: "subscription" }],
    ["paid but canceled", { ...none, plan: "pro", status: "canceled" }, { plan: "free", source: "free" }],
    ["trial running", { ...none, trialEndsAt: later }, { plan: "pro", source: "trial", until: later }],
    ["trial over", { ...none, trialEndsAt: earlier }, { plan: "free", source: "free" }],
    ["trial beats a canceled subscription", { ...none, plan: "business", status: "canceled", trialEndsAt: later }, { plan: "pro", source: "trial" }],
    ["paid beats nothing but loses to a trial", { ...none, plan: "business", status: "active", trialEndsAt: later }, { plan: "pro", source: "trial" }],
    ["complimentary beats everything", { ...none, plan: "pro", status: "active", trialEndsAt: later, complimentaryPlan: "business", complimentaryEndsAt: later }, { plan: "business", source: "complimentary", until: later }],
    ["complimentary without end date", { ...none, complimentaryPlan: "pro" }, { plan: "pro", source: "complimentary" }],
    ["complimentary over", { ...none, complimentaryPlan: "business", complimentaryEndsAt: earlier, plan: "pro", status: "active" }, { plan: "pro", source: "subscription" }],
  ] as const)("%s", ([, subscription, expected]) => {
    expect(resolveEffectivePlan(subscription, now)).toMatchObject(expected);
  });
});

describe("plan limits", () => {
  test("restaurants: 1 on Free, 5 on Business", async ({ ctx }) => {
    const { owner } = await freeBistro(ctx);
    await expect(createRestaurant(owner.ctx, restaurant("second"))).rejects.toMatchObject({ code: "LIMIT_RESTAURANTS" });

    await grantComplimentaryPlan(ctx, owner.orgId, "business", inDays(30));
    for (const n of [2, 3, 4, 5]) await createRestaurant(owner.ctx, restaurant(`resto-${n}`));
    await expect(createRestaurant(owner.ctx, restaurant("resto-6"))).rejects.toMatchObject({ code: "LIMIT_RESTAURANTS" });
  });

  test("menus: 1 per restaurant on Free, unlimited on Pro", async ({ ctx }) => {
    const { owner, restaurantId } = await freeBistro(ctx);
    await expect(createMenu(owner.ctx, { restaurantId, name: "Boissons" })).rejects.toMatchObject({ code: "LIMIT_MENUS" });

    await grantComplimentaryPlan(ctx, owner.orgId, "pro", inDays(30));
    await createMenu(owner.ctx, { restaurantId, name: "Boissons" });
    await createMenu(owner.ctx, { restaurantId, name: "Desserts" });
  });

  test("dishes: 30 per restaurant on Free, hidden ones included", async ({ ctx }) => {
    const { owner, sectionId } = await freeBistro(ctx);
    const ids: string[] = [];
    for (let n = 1; n <= 30; n++) ids.push(await createItem(owner.ctx, dish(sectionId, `Plat ${n}`)));
    await updateItem(owner.ctx, ids[0], { name: "Plat 1", status: "hidden", prices: [{ price: "10" }] });

    await expect(createItem(owner.ctx, dish(sectionId))).rejects.toMatchObject({ code: "LIMIT_DISHES" });
    await grantComplimentaryPlan(ctx, owner.orgId, "pro", inDays(30));
    await createItem(owner.ctx, dish(sectionId, "Plat 31"));
  });

  test("languages: only the default on Free, which can still be changed", async ({ ctx }) => {
    const { owner, restaurantId } = await freeBistro(ctx);
    await expect(setRestaurantLocales(owner.ctx, restaurantId, ["fr", "en"])).rejects.toMatchObject({ code: "LIMIT_LANGUAGES" });

    await updateRestaurant(owner.ctx, restaurantId, { ...restaurant("le-bistro"), defaultLocale: "en" });
    expect((await getMenuLocales(ctx, "le-bistro"))!.locales).toEqual(["en"]);

    await grantComplimentaryPlan(ctx, owner.orgId, "pro", inDays(30));
    await setRestaurantLocales(owner.ctx, restaurantId, ["en", "fr"]);
  });

  test("seats: members and pending invitations, 1 on Free and 2 on Pro", async ({ ctx }) => {
    const { owner } = await freeBistro(ctx);
    const invite = (email: string) => inviteMember(owner.ctx, { email, role: "editor", locale: "fr" });
    await expect(invite("chef@example.test")).rejects.toMatchObject({ code: "LIMIT_SEATS" });

    await grantComplimentaryPlan(ctx, owner.orgId, "pro", inDays(30));
    await invite("chef@example.test");
    await expect(invite("second@example.test")).rejects.toMatchObject({ code: "LIMIT_SEATS" }); // the pending invite takes the seat
  });

  test("dish photos are a paid feature; logo and cover are not", async ({ ctx }) => {
    const { owner, restaurantId, sectionId } = await freeBistro(ctx);
    const itemId = await createItem(owner.ctx, dish(sectionId));
    const png = { contentType: "image/png", size: 100 };

    await expect(requestImageUpload(owner.ctx, { kind: "photo", itemId }, png)).rejects.toMatchObject({ code: "LIMIT_DISH_PHOTOS" });
    await requestImageUpload(owner.ctx, { kind: "logo", restaurantId }, png);
    await grantComplimentaryPlan(ctx, owner.orgId, "pro", inDays(30));
    const { key } = await requestImageUpload(owner.ctx, { kind: "photo", itemId }, png);

    // An upload started before a downgrade cannot be attached after it.
    await grantComplimentaryPlan(ctx, owner.orgId, "pro", new Date(Date.now() - 1000));
    await expect(attachImage(owner.ctx, { kind: "photo", itemId }, key)).rejects.toMatchObject({ code: "LIMIT_DISH_PHOTOS" });
  });

  test("analytics history: 30 days on Free, 180 on Pro, 365 on Business", async ({ ctx }) => {
    const { owner, restaurantId } = await freeBistro(ctx);
    await getScanStats(owner.ctx, restaurantId, { days: 30 });
    await expect(getScanStats(owner.ctx, restaurantId, { days: 90 })).rejects.toMatchObject({ code: "LIMIT_HISTORY" });

    await grantComplimentaryPlan(ctx, owner.orgId, "pro", inDays(30));
    await getScanStats(owner.ctx, restaurantId, { days: 180 });
    await expect(getScanStats(owner.ctx, restaurantId, { days: 365 })).rejects.toMatchObject({ code: "LIMIT_HISTORY" });
  });
});

describe("over limit after a downgrade", () => {
  async function lapsedBusiness(ctx: Ctx) {
    const owner = await createTestOwner(ctx, { plan: "free" });
    await grantComplimentaryPlan(ctx, owner.orgId, "business", inDays(30));
    const first = await createRestaurant(owner.ctx, restaurant("le-bistro"));
    const second = await createRestaurant(owner.ctx, restaurant("la-brasserie"));
    await setRestaurantLocales(owner.ctx, first, ["fr", "en"]);
    const menuId = await createMenu(owner.ctx, { restaurantId: first, name: "Carte" });
    await createMenu(owner.ctx, { restaurantId: first, name: "Boissons" });
    const sectionId = await createSection(owner.ctx, { menuId, name: "Plats" });
    const itemId = await createItem(owner.ctx, dish(sectionId, "Steak"));
    // A photo stored while on Business (uploading needs storage; the key is all that matters here).
    await ctx.db.update(items).set({ photoKey: "r/x/items/y/photo.png" }).where(eq(items.id, itemId));
    await grantComplimentaryPlan(ctx, owner.orgId, "business", new Date(Date.now() - 1000)); // the grant ended
    return { owner, first, second, menuId, sectionId, itemId };
  }

  test("guests still see every restaurant and menu, with the badge and without extras", async ({ ctx }) => {
    await lapsedBusiness(ctx);
    const bistro = (await getPublicMenu(ctx, "le-bistro", "en"))!;
    expect(bistro.showBadge).toBe(true);
    expect(bistro.locale).toBe("fr"); // English is hidden, not deleted
    expect(bistro.locales.map((l) => l.code)).toEqual(["fr"]);
    expect(bistro.menus.map((m) => m.name)).toEqual(["Carte", "Boissons"]);
    expect(bistro.menus[0].sections[0].items[0].photoUrl).toBeNull();
    expect((await getMenuLocales(ctx, "le-bistro"))!.locales).toEqual(["fr"]);
    expect(await getPublicMenu(ctx, "la-brasserie")).not.toBeNull();
  });

  test("owners keep editing and deleting but cannot add more", async ({ ctx }) => {
    const { owner, second, itemId, sectionId, first } = await lapsedBusiness(ctx);
    await updateRestaurant(owner.ctx, second, { ...restaurant("la-brasserie"), name: "La Brasserie" });
    await updateItem(owner.ctx, itemId, { name: "Steak frites", prices: [{ price: "21" }] });
    await createItem(owner.ctx, dish(sectionId, "Soupe")); // dishes are still under 30
    await expect(createRestaurant(owner.ctx, restaurant("third"))).rejects.toMatchObject({ code: "LIMIT_RESTAURANTS" });
    await expect(createMenu(owner.ctx, { restaurantId: first, name: "Desserts" })).rejects.toMatchObject({ code: "LIMIT_MENUS" });
  });

  test("nothing was deleted: upgrading brings everything back", async ({ ctx }) => {
    const { owner } = await lapsedBusiness(ctx);
    await grantComplimentaryPlan(ctx, owner.orgId, "pro", inDays(30));
    const bistro = (await getPublicMenu(ctx, "le-bistro", "en"))!;
    expect(bistro).toMatchObject({ showBadge: false, locale: "en" });
    expect(bistro.menus[0].sections[0].items[0].photoUrl).toContain("photo.png");
  });
});

describe("plan changes reach public menus", () => {
  test("granting or ending a plan refreshes the organization's menus at once", async ({ ctx }) => {
    const { owner, restaurantId } = await freeBistro(ctx);
    await grantComplimentaryPlan(ctx, owner.orgId, "pro", inDays(30));
    expect(revalidateTag).toHaveBeenCalledWith(`restaurant:${restaurantId}`, { expire: 0 });
  });

  test("the daily job refreshes organizations whose trial or complimentary plan just ended", async ({ ctx }) => {
    const { owner, restaurantId } = await freeBistro(ctx);
    const unchanged = await createTestOwner(ctx, { plan: "free" });
    await grantComplimentaryPlan(ctx, unchanged.orgId, "pro", new Date("2026-09-01T00:00:00Z"));
    await createRestaurant(unchanged.ctx, restaurant("autre"));
    await grantComplimentaryPlan(ctx, owner.orgId, "pro", new Date("2026-06-01T10:00:00Z"));
    vi.mocked(revalidateTag).mockClear();

    await refreshExpiredPlans(ctx, new Date("2026-06-02T03:15:00Z"));
    expect(vi.mocked(revalidateTag).mock.calls).toEqual([[`restaurant:${restaurantId}`, { expire: 0 }]]);
  });
});

describe("plan page", () => {
  test("owners see their plan, why, and usage against each limit", async ({ ctx }) => {
    const { owner, sectionId } = await freeBistro(ctx);
    await createItem(owner.ctx, dish(sectionId));
    const usage = await getPlanUsage(owner.ctx);
    expect(usage).toMatchObject({
      plan: "free",
      source: "free",
      restaurants: { used: 1, limit: 1 },
      seats: { used: 1, limit: 1 },
      perRestaurant: [{ name: "le-bistro", menus: { used: 1, limit: 1 }, dishes: { used: 1, limit: 30 }, languages: { used: 1, limit: 1 } }],
    });

    const until = inDays(10);
    await grantComplimentaryPlan(ctx, owner.orgId, "business", until);
    expect(await getPlanUsage(owner.ctx)).toMatchObject({ plan: "business", source: "complimentary", until, restaurants: { limit: 5 } });
  });

  test("editors cannot see it", async ({ ctx }) => {
    const { owner } = await freeBistro(ctx);
    await grantComplimentaryPlan(ctx, owner.orgId, "pro", inDays(30));
    const editor = await createTestOwner(ctx);
    await acceptInvitation(editor.ctx, await inviteMember(owner.ctx, { email: editor.email, role: "editor", locale: "fr" }));
    await expect(getPlanUsage(actingAs(ctx, editor.id, owner.orgId))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
