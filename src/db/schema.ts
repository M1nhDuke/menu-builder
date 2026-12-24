import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Languages menu content can be written in. Adding one is a data change, not a migration.
export const locales = pgTable("locales", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export * from "./auth-schema";
