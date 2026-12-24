import { TransactionRollbackError } from "drizzle-orm";
import { test as base } from "vitest";
import { db } from "@/db";
import type { Ctx } from "@/server/context";

// Each test runs inside a transaction that is rolled back afterwards,
// so tests see the migrated + seeded database and never leak state.
export const test = base.extend<{ ctx: Ctx }>({
  ctx: async ({}, provide) => {
    try {
      await db.transaction(async (tx) => {
        await provide({ db: tx, actor: null });
        tx.rollback();
      });
    } catch (e) {
      if (!(e instanceof TransactionRollbackError)) throw e;
    }
  },
});

export { expect, describe } from "vitest";
