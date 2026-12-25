import { timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { refreshExpiredPlans, sendTrialReminders } from "@/server/plans";
import { rollupScans } from "@/server/scans";

// Daily job (vercel.json): scan rollup, plus refreshing public menus whose plan ended on its own, plus trial reminders. Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  await rollupScans({ db, actor: null });
  await refreshExpiredPlans({ db, actor: null });
  await sendTrialReminders({ db, actor: null });
  return Response.json({ ok: true });
}
