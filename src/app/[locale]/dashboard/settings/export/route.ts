import { notFound } from "next/navigation";
import { exportOrganization } from "@/server/data-rights";
import { DomainError } from "@/server/errors";
import { requireSession } from "@/server/session";

// The data export, downloaded as one JSON file.
export async function GET() {
  const { ctx } = await requireSession();
  const data = await exportOrganization(ctx).catch((e) => {
    if (e instanceof DomainError && e.code === "FORBIDDEN") notFound(); // owners only
    throw e;
  });
  const day = data.exportedAt.toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="menu-builder-export-${day}.json"` },
  });
}
