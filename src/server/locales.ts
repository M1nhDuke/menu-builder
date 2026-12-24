import { asc } from "drizzle-orm";
import { z } from "zod";
import { locales } from "@/db/schema";
import type { Ctx } from "./context";

export async function listLocales(ctx: Ctx) {
  return ctx.db
    .select({ code: locales.code, name: locales.name })
    .from(locales)
    .orderBy(asc(locales.code));
}

const addLocaleInput = z.object({
  code: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/, "language code like 'de' or 'pt-BR'"),
  name: z.string().trim().min(1),
});

export async function addLocale(ctx: Ctx, input: z.input<typeof addLocaleInput>) {
  await ctx.db.insert(locales).values(addLocaleInput.parse(input));
}
