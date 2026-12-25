import { DomainError } from "@/server/errors";
import { getQrCode } from "@/server/qr-codes";
import { qrPng, qrSvg } from "@/server/qr-image";
import { getVerifiedSession, requireSession } from "@/server/session";

// Downloads for members of the restaurant's organization: ?format=svg (default) or png.
export async function GET(request: Request, { params }: RouteContext<"/api/qr/[code]">) {
  if (!(await getVerifiedSession())) return new Response("Unauthorized", { status: 401 });
  const [{ code }, { ctx }] = await Promise.all([params, requireSession()]);
  const qr = await getQrCode(ctx, code).catch((e) => {
    if (e instanceof DomainError) return null;
    throw e;
  });
  if (!qr) return new Response("Not found", { status: 404 });

  const png = new URL(request.url).searchParams.get("format") === "png";
  const name = `qr-${(qr.label ?? qr.id).replace(/[^\w-]+/g, "-")}.${png ? "png" : "svg"}`;
  return new Response(png ? new Uint8Array(await qrPng(qr.id, qr.color)) : await qrSvg(qr.id, qr.color), {
    headers: {
      "Content-Type": png ? "image/png" : "image/svg+xml",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
