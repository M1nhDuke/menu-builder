import { randomUUID } from "node:crypto";
import { user } from "@/db/schema";
import type { Ctx } from "@/server/context";

// Inserts a verified user the way Better Auth would, for service tests.
export async function createTestUser(ctx: Ctx, overrides: { name?: string } = {}) {
  const id = randomUUID();
  await ctx.db.insert(user).values({
    id,
    name: overrides.name ?? "Test User",
    email: `${id}@example.test`,
    emailVerified: true,
  });
  return { id };
}
