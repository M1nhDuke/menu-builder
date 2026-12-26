import { eq } from "drizzle-orm";
import { subscriptions, user } from "@/db/schema";
import { createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import { extendTrial, getOrganizationForAdmin, searchOrganizations, setComplimentaryPlan, setSuspended } from "./admin";
import { createRestaurant, getPublicMenu } from "./catalog";
import type { Ctx } from "./context";
import { listOrganizationsOf } from "./organizations";
import { effectivePlanOf, startTrial } from "./plans";
import { createQrCode, resolveQrCode } from "./qr-codes";
import { getMenuLocales } from "./translations";

const ymd = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function platformAdmin(ctx: Ctx) {
  const admin = await createTestOwner(ctx, { email: "ops@example.test" });
  await ctx.db.update(user).set({ platformAdmin: true }).where(eq(user.id, admin.id));
  return admin;
}

describe("admin area access", () => {
  test("an owner who isn't a platform admin, or no one, is refused everywhere", async ({ ctx }) => {
    const customer = await createTestOwner(ctx, { plan: "free" });
    const other = await createTestOwner(ctx);
    const organizationId = customer.orgId;
    for (const as of [other.ctx, { db: ctx.db, actor: null }]) {
      await expect(searchOrganizations(as, "")).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(getOrganizationForAdmin(as, organizationId)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(setComplimentaryPlan(as, { organizationId, plan: "business", note: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(extendTrial(as, { organizationId, until: ymd(10), note: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(setSuspended(as, { organizationId, suspended: true, note: "x" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect((await effectivePlanOf(ctx.db, organizationId)).plan).toBe("free");
  });
});

describe("search", () => {
  test("finds an organization by a member's email, with its plan and owners", async ({ ctx }) => {
    const admin = await platformAdmin(ctx);
    const customer = await createTestOwner(ctx, { name: "Jean", email: "jean@bistro.test", plan: "free" });
    const [hit, ...rest] = await searchOrganizations(admin.ctx, "JEAN@bistro");
    expect(rest).toEqual([]);
    expect(hit).toMatchObject({ id: customer.orgId, owners: ["jean@bistro.test"], effective: { plan: "free", source: "free" }, suspendedAt: null });
  });

  test("an empty search lists the newest organizations; wildcards match literally", async ({ ctx }) => {
    const admin = await platformAdmin(ctx);
    const customer = await createTestOwner(ctx);
    expect((await searchOrganizations(admin.ctx, "")).map((o) => o.id)).toEqual(expect.arrayContaining([customer.orgId, admin.orgId]));
    expect(await searchOrganizations(admin.ctx, "%")).toEqual([]);
  });
});

describe("complimentary plan", () => {
  test("granting and ending it changes the effective plan and is recorded with its note", async ({ ctx }) => {
    const admin = await platformAdmin(ctx);
    const { orgId: organizationId } = await createTestOwner(ctx, { plan: "free" });
    await setComplimentaryPlan(admin.ctx, { organizationId, plan: "business", until: ymd(30), note: "Partner restaurant" });
    expect(await effectivePlanOf(ctx.db, organizationId)).toMatchObject({ plan: "business", source: "complimentary" });

    await setComplimentaryPlan(admin.ctx, { organizationId, plan: "none", until: "", note: "Partnership over" });
    expect((await effectivePlanOf(ctx.db, organizationId)).plan).toBe("free");
    const { actions } = await getOrganizationForAdmin(admin.ctx, organizationId);
    expect(actions.map((a) => [a.admin, a.detail, a.note])).toEqual([
      ["ops@example.test", "none", "Partnership over"],
      ["ops@example.test", `business until ${ymd(30)}`, "Partner restaurant"],
    ]);
  });

  test("a note is required, and the end date can't be in the past", async ({ ctx }) => {
    const admin = await platformAdmin(ctx);
    const { orgId: organizationId } = await createTestOwner(ctx, { plan: "free" });
    await expect(setComplimentaryPlan(admin.ctx, { organizationId, plan: "pro", note: "  " })).rejects.toThrow();
    await expect(setComplimentaryPlan(admin.ctx, { organizationId, plan: "pro", until: ymd(-2), note: "x" })).rejects.toThrow();
    expect((await effectivePlanOf(ctx.db, organizationId)).plan).toBe("free");
  });
});

describe("trial extension", () => {
  test("is refused for an organization that never started a trial", async ({ ctx }) => {
    const admin = await platformAdmin(ctx);
    const { orgId: organizationId } = await createTestOwner(ctx, { plan: "free" });
    await expect(extendTrial(admin.ctx, { organizationId, until: ymd(10), note: "x" })).rejects.toMatchObject({ code: "NO_TRIAL" });
  });

  test("reopens an ended trial, and a new reminder will go out", async ({ ctx }) => {
    const admin = await platformAdmin(ctx);
    const owner = await createTestOwner(ctx, { plan: "free" });
    await startTrial(owner.ctx);
    await ctx.db.update(subscriptions).set({ trialEndsAt: new Date(Date.now() - 1000), trialReminderSentAt: new Date() }).where(eq(subscriptions.organizationId, owner.orgId));

    await extendTrial(admin.ctx, { organizationId: owner.orgId, until: ymd(14), note: "Was ill during the trial" });
    expect(await effectivePlanOf(ctx.db, owner.orgId)).toMatchObject({ plan: "pro", source: "trial", subscription: { trialReminderSentAt: null } });
  });
});

describe("suspension", () => {
  test("takes the organization's menus and QR codes offline until lifted; the owner still sees the dashboard", async ({ ctx }) => {
    const admin = await platformAdmin(ctx);
    const owner = await createTestOwner(ctx);
    const restaurantId = await createRestaurant(owner.ctx, { name: "Bistro", slug: "bistro-suspended", currency: "EUR", defaultLocale: "fr" });
    const code = await createQrCode(owner.ctx, { restaurantId });
    const pub = { db: ctx.db, actor: null };

    await setSuspended(admin.ctx, { organizationId: owner.orgId, suspended: true, note: "Phishing links in menu" });
    expect(await getPublicMenu(pub, "bistro-suspended")).toBeNull();
    expect(await getMenuLocales(pub, "bistro-suspended")).toBeNull();
    expect(await resolveQrCode(pub, code)).toBeNull();
    const [org] = await listOrganizationsOf(pub, owner.id);
    expect(org.suspendedAt).toBeInstanceOf(Date);

    await setSuspended(admin.ctx, { organizationId: owner.orgId, suspended: false, note: "Links removed" });
    expect(await getPublicMenu(pub, "bistro-suspended")).toMatchObject({ name: "Bistro" });
    expect(await resolveQrCode(pub, code)).toBe("/m/bistro-suspended");
    expect((await getOrganizationForAdmin(admin.ctx, owner.orgId)).actions.map((a) => a.kind)).toEqual(["unsuspend", "suspend"]);
  });

  test("an unknown organization is not found", async ({ ctx }) => {
    const admin = await platformAdmin(ctx);
    await expect(setSuspended(admin.ctx, { organizationId: "nope", suspended: true, note: "x" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
