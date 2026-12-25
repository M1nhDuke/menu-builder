import { db } from "@/db";
import { resolveQrCode } from "@/server/qr-codes";

// Scanned from a table: always look up the current menu URL (302, so nothing caches the target).
export async function GET(request: Request, { params }: RouteContext<"/q/[code]">) {
  const { code } = await params;
  const target = await resolveQrCode({ db, actor: null }, code);
  if (!target) return new Response("Not found", { status: 404 });
  return Response.redirect(new URL(target, request.url), 302);
}
