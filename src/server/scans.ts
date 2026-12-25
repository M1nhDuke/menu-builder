import { createHash, randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { qrCodes, restaurants, scanEvents, scanSalts } from "@/db/schema";
import { isBot } from "@/lib/bots";
import { negotiateLocale } from "@/lib/negotiate-locale";
import { addDays, dayIn } from "@/lib/time-zone";
import { ownedRestaurant } from "./catalog";
import { actorOf } from "./access";
import type { Ctx } from "./context";
import { assertHistory } from "./plans";

// Privacy design: docs/adr/0001-anonymous-scan-counting.md
// Rollup cut-offs in UTC days. A restaurant day ends at most ~12 hours after the UTC day of the
// same date (UTC-12), so at the 03:15 UTC run a salt from two UTC days ago is finished everywhere.
const SALT_DAYS = 1; // salts dated before (today - 1) are deleted: past hashes become unlinkable
const RAW_DAYS = 2; // raw scans are kept a day longer, so a late rollup can still recount them
const HISTORY_DAYS = 366;

async function saltFor(db: Ctx["db"], day: string) {
  await db.insert(scanSalts).values({ day, salt: randomBytes(16).toString("base64url") }).onConflictDoNothing();
  const [row] = await db.select({ salt: scanSalts.salt }).from(scanSalts).where(eq(scanSalts.day, day));
  return row.salt;
}

// Public, called after the /q redirect has been sent. Returns whether the request counted as a scan.
export async function recordScan(
  ctx: Ctx,
  input: { code: string; ip: string; userAgent: string | null; acceptLanguage: string | null; at?: Date },
) {
  if (isBot(input.userAgent)) return false;
  const code = z.string().max(20).safeParse(input.code);
  if (!code.success) return false;
  const [qr] = await ctx.db
    .select({
      restaurantId: qrCodes.restaurantId,
      menuId: qrCodes.menuId,
      label: qrCodes.label,
      timeZone: restaurants.timeZone,
      defaultLocale: restaurants.defaultLocale,
      locales: restaurants.enabledLocales,
    })
    .from(qrCodes)
    .innerJoin(restaurants, eq(restaurants.id, qrCodes.restaurantId))
    .where(eq(qrCodes.id, code.data));
  if (!qr) return false;

  const day = dayIn(input.at ?? new Date(), qr.timeZone);
  const salt = await saltFor(ctx.db, day);
  const visitorHash = createHash("sha256").update(`${salt}\n${input.ip}\n${input.userAgent}`).digest("base64url");
  await ctx.db
    .insert(scanEvents)
    .values({
      restaurantId: qr.restaurantId,
      qrCodeId: code.data,
      menuId: qr.menuId,
      tableLabel: qr.label,
      locale: negotiateLocale(qr, input.acceptLanguage),
      day,
      visitorHash,
    })
    .onConflictDoNothing(); // once per visitor, QR code and restaurant day
  return true;
}

// Daily job (safe to re-run): rebuilds the totals of every day that still has raw scans, then
// deletes raw scans and salts older than RAW_DAYS and totals older than the longest history.
export async function rollupScans(ctx: Ctx, at = new Date()) {
  const today = at.toISOString().slice(0, 10);
  await ctx.db.transaction(async (tx) => {
    await tx.execute(sql`
      DELETE FROM scan_daily d USING (SELECT DISTINCT restaurant_id, day FROM scan_events) e
      WHERE d.restaurant_id = e.restaurant_id AND d.day = e.day`);
    await tx.execute(sql`
      INSERT INTO scan_daily (restaurant_id, day, table_label, locale, menu_id, scans)
      SELECT restaurant_id, day, table_label, locale, menu_id, count(*) FROM scan_events GROUP BY 1, 2, 3, 4, 5`);
    await tx.execute(sql`DELETE FROM scan_events WHERE day < ${addDays(today, -RAW_DAYS)}`);
    await tx.execute(sql`DELETE FROM scan_salts WHERE day < ${addDays(today, -SALT_DAYS)}`);
    await tx.execute(sql`DELETE FROM scan_daily WHERE day < ${addDays(today, -HISTORY_DAYS)}`);
  });
}

const statsInput = z.object({ days: z.number().int().min(1).max(HISTORY_DAYS) });

// Scans for the last `days` restaurant days, today included. Days that still have raw scans are
// counted live from them; older days come from the rolled-up totals.
export async function getScanStats(ctx: Ctx, restaurantId: string, input: { days: number; at?: Date }) {
  const { restaurantId: id, name, timeZone } = await ownedRestaurant(ctx, restaurantId);
  const { days } = statsInput.parse(input);
  const historyDays = await assertHistory(ctx.db, actorOf(ctx).orgId, days);
  const to = dayIn(input.at ?? new Date(), timeZone);
  const from = addDays(to, -(days - 1));

  const rows = (await ctx.db.execute(sql`
    WITH live AS (
      SELECT day, table_label, locale, count(*)::int AS scans FROM scan_events
      WHERE restaurant_id = ${id} AND day BETWEEN ${from} AND ${to} GROUP BY 1, 2, 3
    )
    SELECT day::text, table_label, locale, scans FROM live
    UNION ALL
    SELECT day::text, table_label, locale, sum(scans)::int FROM scan_daily
    WHERE restaurant_id = ${id} AND day BETWEEN ${from} AND ${to} AND day NOT IN (SELECT day FROM live)
    GROUP BY 1, 2, 3`)) as unknown as { day: string; table_label: string | null; locale: string; scans: number }[];

  const sum = <K>(key: (r: (typeof rows)[number]) => K) => {
    const totals = new Map<K, number>();
    for (const r of rows) totals.set(key(r), (totals.get(key(r)) ?? 0) + r.scans);
    return totals;
  };
  const byDay = sum((r) => r.day);
  const ranked = <K>(totals: Map<K, number>) => [...totals].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));

  return {
    restaurant: { id, name },
    historyDays,
    total: rows.reduce((n, r) => n + r.scans, 0),
    perDay: Array.from({ length: days }, (_, i) => addDays(from, i)).map((day) => ({ day, scans: byDay.get(day) ?? 0 })),
    perTable: ranked(sum((r) => r.table_label)).map(([table, scans]) => ({ table, scans })),
    perLanguage: ranked(sum((r) => r.locale)).map(([locale, scans]) => ({ locale, scans })),
  };
}
