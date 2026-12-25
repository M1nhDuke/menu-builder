import { createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import { createMenu, createRestaurant } from "./catalog";
import type { Ctx } from "./context";
import { createQrCode, deleteQrCode } from "./qr-codes";
import { getScanStats, recordScan, rollupScans } from "./scans";
import { setRestaurantLocales } from "./translations";

const bistro = { name: "Le Bistro", slug: "le-bistro", currency: "EUR", defaultLocale: "fr" };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";
const at = (iso: string) => new Date(iso);

async function bistroWithCodes(ctx: Ctx, restaurant: Partial<typeof bistro> & { timeZone?: string } = {}) {
  const owner = await createTestOwner(ctx);
  const restaurantId = await createRestaurant(owner.ctx, { ...bistro, ...restaurant });
  const table4 = await createQrCode(owner.ctx, { restaurantId, label: "Table 4" });
  const table5 = await createQrCode(owner.ctx, { restaurantId, label: "Table 5" });
  const counter = await createQrCode(owner.ctx, { restaurantId });
  return { owner, restaurantId, table4, table5, counter };
}

const scan = (ctx: Ctx, code: string, when: string, visitor = { ip: "203.0.113.7", userAgent: IPHONE }, acceptLanguage = "fr-FR") =>
  recordScan(ctx, { code, ...visitor, acceptLanguage, at: at(when) });

describe("scan logging", () => {
  test("a visitor counts once per QR code and restaurant day", async ({ ctx }) => {
    const b = await bistroWithCodes(ctx);
    const other = { ip: "198.51.100.2", userAgent: ANDROID };

    await scan(ctx, b.table4, "2026-03-10T12:00:00Z");
    await scan(ctx, b.table4, "2026-03-10T12:05:00Z"); // re-scan: same visitor, code and day
    await scan(ctx, b.table5, "2026-03-10T12:10:00Z"); // another table counts
    await scan(ctx, b.table4, "2026-03-10T12:15:00Z", other); // another visitor counts
    await scan(ctx, b.table4, "2026-03-11T12:00:00Z"); // next day counts again

    const stats = await getScanStats(b.owner.ctx, b.restaurantId, { days: 7, at: at("2026-03-11T18:00:00Z") });
    expect(stats.total).toBe(4);
    expect(stats.perDay.slice(-2)).toEqual([
      { day: "2026-03-10", scans: 3 },
      { day: "2026-03-11", scans: 1 },
    ]);
  });

  test("bots, link previews and unknown codes are not scans", async ({ ctx }) => {
    const b = await bistroWithCodes(ctx);
    const previews = [
      "WhatsApp/2.24.1 A",
      "facebookexternalhit/1.1",
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "TelegramBot (like TwitterBot)",
      "curl/8.7.1",
      "",
    ];
    for (const userAgent of previews) {
      expect(await recordScan(ctx, { code: b.table4, ip: "203.0.113.9", userAgent, acceptLanguage: null, at: at("2026-03-10T12:00:00Z") })).toBe(false);
    }
    expect(await scan(ctx, "doesnotexist", "2026-03-10T12:00:00Z")).toBe(false);

    expect((await getScanStats(b.owner.ctx, b.restaurantId, { days: 7, at: at("2026-03-10T18:00:00Z") })).total).toBe(0);
  });

  test("days are counted in the restaurant's time zone", async ({ ctx }) => {
    const b = await bistroWithCodes(ctx, { slug: "chez-montreal", timeZone: "America/Toronto" });
    await scan(ctx, b.table4, "2026-03-11T03:30:00Z"); // 23:30 on March 10 in Montreal

    const stats = await getScanStats(b.owner.ctx, b.restaurantId, { days: 2, at: at("2026-03-11T15:00:00Z") });
    expect(stats.perDay).toEqual([
      { day: "2026-03-10", scans: 1 },
      { day: "2026-03-11", scans: 0 },
    ]);
  });

  test("scans keep their table and language, even after the QR code is deleted", async ({ ctx }) => {
    const b = await bistroWithCodes(ctx);
    await setRestaurantLocales(b.owner.ctx, b.restaurantId, ["fr", "en"]);
    const tourist = { ip: "192.0.2.44", userAgent: ANDROID };

    await scan(ctx, b.table4, "2026-03-10T12:00:00Z");
    await scan(ctx, b.table4, "2026-03-10T12:00:00Z", tourist, "en-US,en;q=0.9");
    await scan(ctx, b.counter, "2026-03-10T13:00:00Z", tourist, "de-DE"); // not enabled → default
    await deleteQrCode(b.owner.ctx, b.table4);

    const stats = await getScanStats(b.owner.ctx, b.restaurantId, { days: 1, at: at("2026-03-10T18:00:00Z") });
    expect(stats.perTable).toEqual([
      { table: "Table 4", scans: 2 },
      { table: null, scans: 1 },
    ]);
    expect(stats.perLanguage).toEqual([
      { locale: "fr", scans: 2 },
      { locale: "en", scans: 1 },
    ]);
  });
});

describe("daily rollup", () => {
  test("totals survive the raw scans being rolled up and deleted", async ({ ctx }) => {
    const b = await bistroWithCodes(ctx);
    const menuId = await createMenu(b.owner.ctx, { restaurantId: b.restaurantId, name: "Carte" });
    const drinks = await createQrCode(b.owner.ctx, { restaurantId: b.restaurantId, label: "Bar", menuId });
    await scan(ctx, b.table4, "2026-03-01T12:00:00Z");
    await scan(ctx, drinks, "2026-03-01T12:00:00Z");
    await scan(ctx, b.table4, "2026-03-02T12:00:00Z", { ip: "198.51.100.2", userAgent: ANDROID });
    const before = await getScanStats(b.owner.ctx, b.restaurantId, { days: 30, at: at("2026-03-10T12:00:00Z") });

    await rollupScans(ctx, at("2026-03-10T03:00:00Z")); // days older than 2 days: raw deleted
    await rollupScans(ctx, at("2026-03-10T03:05:00Z")); // safe to run twice

    const after = await getScanStats(b.owner.ctx, b.restaurantId, { days: 30, at: at("2026-03-10T12:00:00Z") });
    expect(after).toEqual(before);
    expect(after.total).toBe(3);
    // Raw rows are gone: the same visitor scanning that old day again cannot be deduplicated
    // against them, but a past day is no longer scannable anyway. Today's scans still dedupe.
  });

  test("recent days are rolled up but stay live, then today's scans add to them", async ({ ctx }) => {
    const b = await bistroWithCodes(ctx);
    await scan(ctx, b.table4, "2026-03-10T09:00:00Z");
    await rollupScans(ctx, at("2026-03-10T10:00:00Z"));
    await scan(ctx, b.table4, "2026-03-10T11:00:00Z"); // same visitor: still deduplicated
    await scan(ctx, b.table5, "2026-03-10T11:00:00Z");
    await rollupScans(ctx, at("2026-03-10T12:00:00Z"));

    const stats = await getScanStats(b.owner.ctx, b.restaurantId, { days: 1, at: at("2026-03-10T18:00:00Z") });
    expect(stats.total).toBe(2);
  });

  test("totals older than 12 months are deleted", async ({ ctx }) => {
    const b = await bistroWithCodes(ctx);
    await scan(ctx, b.table4, "2025-01-15T12:00:00Z");
    await scan(ctx, b.table4, "2026-01-15T12:00:00Z");
    await rollupScans(ctx, at("2026-03-10T03:00:00Z"));

    const stats = await getScanStats(b.owner.ctx, b.restaurantId, { days: 365, at: at("2026-03-10T12:00:00Z") });
    expect(stats.total).toBe(1);
    const longAgo = await getScanStats(b.owner.ctx, b.restaurantId, { days: 365, at: at("2025-03-01T12:00:00Z") });
    expect(longAgo.total).toBe(0);
  });
});

describe("scan statistics", () => {
  test("only members of the restaurant's organization see them", async ({ ctx }) => {
    const b = await bistroWithCodes(ctx);
    const outsider = await createTestOwner(ctx);
    await expect(getScanStats(outsider.ctx, b.restaurantId, { days: 7 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("days without scans are zero and the range is limited", async ({ ctx }) => {
    const b = await bistroWithCodes(ctx);
    const stats = await getScanStats(b.owner.ctx, b.restaurantId, { days: 7, at: at("2026-03-10T12:00:00Z") });
    expect(stats.perDay.map((d) => d.day)).toEqual(["2026-03-04", "2026-03-05", "2026-03-06", "2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10"]);
    expect(stats.perDay.every((d) => d.scans === 0)).toBe(true);
    await expect(getScanStats(b.owner.ctx, b.restaurantId, { days: 1000 })).rejects.toThrow();
  });
});
