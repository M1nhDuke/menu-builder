import { eq } from "drizzle-orm";
import { vi } from "vitest";
import { organization, scanDaily, subscriptions, user } from "@/db/schema";
import { actingAs, createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import { deleteOrganization, deleteUser, exportOrganization } from "./data-rights";
import { attachImage, requestImageUpload } from "./branding";
import { createItem, createMenu, createRestaurant, createSection, getPublicMenu } from "./catalog";
import type { Ctx } from "./context";
import { listOrganizationsOf } from "./organizations";
import { createQrCode, resolveQrCode } from "./qr-codes";
import { describeObject } from "./storage";
import { acceptInvitation, changeRole, inviteMember, listTeam } from "./team";
import { saveMenuTranslation, setRestaurantLocales } from "./translations";

// Only the Stripe API is faked: it is the system boundary.
const fake = vi.hoisted(() => ({ subscriptions: { cancel: vi.fn(async () => ({})) } }));
vi.mock("./stripe", () => ({ stripe: () => fake }));

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]);

// An organization with one of everything: a translated menu, a QR code, a scan total, a stored logo and a second member.
async function fullBistro(ctx: Ctx, slug = "le-bistro") {
  const owner = await createTestOwner(ctx, { name: "Chez Paul" });
  const restaurantId = await createRestaurant(owner.ctx, { name: "Le Bistro", slug, currency: "EUR", defaultLocale: "fr" });
  await setRestaurantLocales(owner.ctx, restaurantId, ["fr", "en"]);
  const menuId = await createMenu(owner.ctx, { restaurantId, name: "Carte" });
  const sectionId = await createSection(owner.ctx, { menuId, name: "Plats" });
  const itemId = await createItem(owner.ctx, { sectionId, name: "Steak frites", prices: [{ price: "19" }] });
  await saveMenuTranslation(owner.ctx, menuId, "en", { name: "Menu", sections: [{ id: sectionId, name: "Mains", description: "" }], items: [{ id: itemId, name: "Steak and chips", description: "" }], prices: [] });
  const code = await createQrCode(owner.ctx, { restaurantId, label: "Table 4" });
  await ctx.db.insert(scanDaily).values({ restaurantId, day: "2026-12-01", tableLabel: "Table 4", locale: "fr", scans: 12 });
  const { key, url } = await requestImageUpload(owner.ctx, { kind: "logo", restaurantId }, { contentType: "image/png", size: PNG.length });
  expect((await fetch(url, { method: "PUT", body: PNG, headers: { "content-type": "image/png" } })).ok).toBe(true);
  await attachImage(owner.ctx, { kind: "logo", restaurantId }, key);
  const editor = await createTestOwner(ctx, { name: "Marie" });
  await acceptInvitation(editor.ctx, await inviteMember(owner.ctx, { email: editor.email, role: "editor", locale: "fr" }));
  return { owner, editor, restaurantId, menuId, itemId, code, logoKey: key };
}

describe("data export", () => {
  test("holds everything the organization entered, its team and its daily scan totals, and nothing of other organizations", async ({ ctx }) => {
    const { owner, editor, code } = await fullBistro(ctx);
    await fullBistro(ctx, "autre-bistro");
    const data = await exportOrganization(owner.ctx);

    expect(data.organization.name).toBe("Chez Paul");
    expect(data.members.map((m) => [m.email, m.role])).toEqual(expect.arrayContaining([[owner.email, "owner"], [editor.email, "editor"]]));
    expect(data.restaurants).toEqual([expect.objectContaining({ slug: "le-bistro", enabledLocales: ["fr", "en"], logoUrl: expect.stringContaining("/logo/") })]);
    expect(data.menuTranslations.map((t) => t.name).sort()).toEqual(["Carte", "Menu"]);
    expect(data.sectionTranslations.map((t) => t.name).sort()).toEqual(["Mains", "Plats"]);
    expect(data.itemTranslations.map((t) => t.name).sort()).toEqual(["Steak and chips", "Steak frites"]);
    expect(data.itemPrices).toEqual([expect.objectContaining({ amount: 1900 })]);
    expect(data.qrCodes).toEqual([expect.objectContaining({ id: code, label: "Table 4" })]);
    expect(data.scanTotals).toEqual([expect.objectContaining({ day: "2026-12-01", scans: 12 })]);
  });

  test("only owners can export", async ({ ctx }) => {
    const { owner, editor } = await fullBistro(ctx);
    await expect(exportOrganization(actingAs(ctx, editor.id, owner.orgId))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("organization deletion", () => {
  test("erases everything after the owner types its name: subscription canceled, menus and QR codes gone, images deleted", async ({ ctx }) => {
    const { owner, editor, code, logoKey } = await fullBistro(ctx);
    const other = await fullBistro(ctx, "autre-bistro");
    await ctx.db.update(subscriptions).set({ stripeCustomerId: "cus_1", stripeSubscriptionId: "sub_1", plan: "pro", status: "active" }).where(eq(subscriptions.organizationId, owner.orgId));

    await expect(deleteOrganization(owner.ctx, { confirmation: "Chez Pierre" })).rejects.toMatchObject({ code: "CONFIRMATION_MISMATCH" });
    await deleteOrganization(owner.ctx, { confirmation: " Chez Paul " });

    expect(fake.subscriptions.cancel).toHaveBeenCalledWith("sub_1");
    expect(await getPublicMenu(ctx, "le-bistro")).toBeNull();
    expect(await resolveQrCode(ctx, code)).toBeNull();
    expect(await describeObject(logoKey)).toBeNull();
    expect(await ctx.db.select().from(organization).where(eq(organization.id, owner.orgId))).toEqual([]);
    // People keep their users; another organization is untouched.
    expect(await listOrganizationsOf(ctx, editor.id)).toEqual([expect.objectContaining({ id: editor.orgId })]);
    expect(await getPublicMenu(ctx, "autre-bistro")).not.toBeNull();
    expect(await describeObject(other.logoKey)).not.toBeNull();
  });

  test("only owners, and only their own organization", async ({ ctx }) => {
    const { owner, editor } = await fullBistro(ctx);
    await expect(deleteOrganization(actingAs(ctx, editor.id, owner.orgId), { confirmation: "Chez Paul" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const stranger = await createTestOwner(ctx, { name: "Chez Paul" }); // same name, other organization
    await deleteOrganization(stranger.ctx, { confirmation: "Chez Paul" });
    expect(await getPublicMenu(ctx, "le-bistro")).not.toBeNull();
  });
});

describe("user deletion", () => {
  test("refused while the person is the last owner of an organization that has other members", async ({ ctx }) => {
    const { owner } = await fullBistro(ctx);
    await expect(deleteUser(owner.ctx, { confirmation: owner.email })).rejects.toMatchObject({ code: "LAST_OWNER" });
  });

  test("an editor leaves the organization they joined; their own organization goes with them", async ({ ctx }) => {
    const { owner, editor } = await fullBistro(ctx);
    await expect(deleteUser(editor.ctx, { confirmation: "someone@else.test" })).rejects.toMatchObject({ code: "CONFIRMATION_MISMATCH" });
    await deleteUser(editor.ctx, { confirmation: editor.email.toUpperCase() });

    expect(await ctx.db.select().from(user).where(eq(user.id, editor.id))).toEqual([]);
    expect(await ctx.db.select().from(organization).where(eq(organization.id, editor.orgId))).toEqual([]);
    expect((await listTeam(owner.ctx)).members.map((m) => m.email)).toEqual([owner.email]);
    expect(await getPublicMenu(ctx, "le-bistro")).not.toBeNull();
  });

  test("a co-owner can go: the organization keeps its other owner", async ({ ctx }) => {
    const { owner, editor } = await fullBistro(ctx);
    const member = (await listTeam(owner.ctx)).members.find((m) => m.userId === editor.id)!;
    await changeRole(owner.ctx, { memberId: member.id, role: "owner" });
    await deleteUser(owner.ctx, { confirmation: owner.email });
    expect(await getPublicMenu(ctx, "le-bistro")).not.toBeNull();
    expect((await listTeam(actingAs(ctx, editor.id, owner.orgId))).members.map((m) => m.email)).toEqual([editor.email]);
  });
});
