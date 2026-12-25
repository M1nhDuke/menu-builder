import { after } from "next/server";
import { db } from "@/db";
import { resolveQrCode } from "@/server/qr-codes";
import { recordScan } from "@/server/scans";

// Scanned from a table: always look up the current menu URL (302, so nothing caches the target).
// The scan is recorded after the response is sent, so logging never slows the guest down.
export async function GET(request: Request, { params }: RouteContext<"/q/[code]">) {
  const { code } = await params;
  const ctx = { db, actor: null };
  const target = await resolveQrCode(ctx, code);
  // A deleted organization's printed codes land here; the guest's language isn't known yet, so both.
  if (!target) return new Response("This menu is no longer available.\nCe menu n’est plus disponible.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });

  const h = request.headers;
  const prefetch = [h.get("purpose"), h.get("sec-purpose"), h.get("next-router-prefetch")].some((v) => v && /prefetch|1/.test(v));
  if (request.method === "GET" && !prefetch) {
    after(() =>
      recordScan(ctx, {
        code,
        ip: h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "",
        userAgent: h.get("user-agent"),
        acceptLanguage: h.get("accept-language"),
      }).catch((e) => console.error("[scans] not recorded:", e)),
    );
  }
  return Response.redirect(new URL(target, request.url), 302);
}
