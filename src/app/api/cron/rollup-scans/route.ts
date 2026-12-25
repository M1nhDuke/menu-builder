import { timingSafeEqual } from "node:crypto";
import { db } from "@/db";
import { rollupScans } from "@/server/scans";

// Daily job (vercel.json). Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (!secret || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  await rollupScans({ db, actor: null });
  return Response.json({ ok: true });
}
