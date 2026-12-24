import type { Db } from "@/db";

// Every domain service takes this first. Adapters (server actions, route handlers)
// build it from the session; tests build it from a rolled-back transaction.
export type Ctx = {
  db: Db;
  actor: { userId: string; orgId: string } | null;
};
