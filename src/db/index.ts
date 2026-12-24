import { drizzle, type PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import type { PgDatabase } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "./schema";

// Connects lazily on first query.
export const db = drizzle(postgres(process.env.DATABASE_URL!), { schema });

// Accepts both the root db and a transaction, so services compose and tests can roll back.
export type Db = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;
