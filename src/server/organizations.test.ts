import { createTestUser } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import { ensureOrganizationFor, listOrganizationsOf } from "./organizations";

describe("organization auto-creation at signup", () => {
  test("a new user owns an organization named after them", async ({ ctx }) => {
    const user = await createTestUser(ctx, { name: "Chez Marie" });

    await ensureOrganizationFor(ctx, user.id);

    expect(await listOrganizationsOf(ctx, user.id)).toEqual([
      expect.objectContaining({ name: "Chez Marie", role: "owner" }),
    ]);
  });

  test("is idempotent, so a missed signup hook heals on next sign-in", async ({ ctx }) => {
    const user = await createTestUser(ctx);

    const first = await ensureOrganizationFor(ctx, user.id);
    const second = await ensureOrganizationFor(ctx, user.id);

    expect(second).toBe(first);
    expect(await listOrganizationsOf(ctx, user.id)).toHaveLength(1);
  });
});
