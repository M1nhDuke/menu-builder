import { sql } from "drizzle-orm";
import { ITEM_STATUSES } from "../lib/dietary";
import { integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { organization } from "./auth-schema";

// Languages menu content can be written in. Adding one is a data change, not a migration.
export const locales = pgTable("locales", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export * from "./auth-schema";

// --- Menu catalog: restaurant → menu → section → item → price ---
// Translatable text lives in *_translations rows keyed by (entity, locale).

const id = () => uuid("id").primaryKey().defaultRandom();
const position = () => integer("position").notNull();
const localeRef = () => text("locale").notNull().references(() => locales.code);

export const restaurants = pgTable("restaurants", {
  id: id(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  currency: text("currency").notNull(), // ISO 4217
  defaultLocale: text("default_locale").notNull().references(() => locales.code),
  // Languages guests can pick; always contains defaultLocale. Codes from the locales table.
  enabledLocales: text("enabled_locales").array().notNull().default(sql`'{}'`),
  // Branding: image columns hold storage object keys, not URLs (the public origin can change).
  logoKey: text("logo_key"),
  coverKey: text("cover_key"),
  accentColor: text("accent_color"),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  website: text("website"),
  hours: text("hours"), // free text, one line per day range
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const menus = pgTable("menus", {
  id: id(),
  restaurantId: uuid("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  position: position(),
});

export const menuTranslations = pgTable(
  "menu_translations",
  {
    menuId: uuid("menu_id")
      .notNull()
      .references(() => menus.id, { onDelete: "cascade" }),
    locale: localeRef(),
    name: text("name").notNull(),
  },
  (t) => [primaryKey({ columns: [t.menuId, t.locale] })],
);

export const sections = pgTable("sections", {
  id: id(),
  menuId: uuid("menu_id")
    .notNull()
    .references(() => menus.id, { onDelete: "cascade" }),
  position: position(),
});

export const sectionTranslations = pgTable(
  "section_translations",
  {
    sectionId: uuid("section_id")
      .notNull()
      .references(() => sections.id, { onDelete: "cascade" }),
    locale: localeRef(),
    name: text("name").notNull(),
    description: text("description"),
  },
  (t) => [primaryKey({ columns: [t.sectionId, t.locale] })],
);

export const items = pgTable("items", {
  id: id(),
  sectionId: uuid("section_id")
    .notNull()
    .references(() => sections.id, { onDelete: "cascade" }),
  position: position(),
  status: text("status", { enum: ITEM_STATUSES }).notNull().default("available"),
  allergens: text("allergens").array().notNull().default(sql`'{}'`), // codes from src/lib/dietary.ts
  dietary: text("dietary").array().notNull().default(sql`'{}'`),
  photoKey: text("photo_key"),
});

export const itemTranslations = pgTable(
  "item_translations",
  {
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    locale: localeRef(),
    name: text("name").notNull(),
    description: text("description"),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.locale] })],
);

export const itemPrices = pgTable("item_prices", {
  id: id(),
  itemId: uuid("item_id")
    .notNull()
    .references(() => items.id, { onDelete: "cascade" }),
  position: position(),
  amount: integer("amount").notNull(), // minor units of the restaurant's currency
});

export const itemPriceTranslations = pgTable(
  "item_price_translations",
  {
    priceId: uuid("price_id")
      .notNull()
      .references(() => itemPrices.id, { onDelete: "cascade" }),
    locale: localeRef(),
    label: text("label").notNull(),
  },
  (t) => [primaryKey({ columns: [t.priceId, t.locale] })],
);

// Printed on tables: the id is the immutable short code in /q/{id}, so it never changes.
export const qrCodes = pgTable("qr_codes", {
  id: text("id").primaryKey(),
  restaurantId: uuid("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  menuId: uuid("menu_id").references(() => menus.id, { onDelete: "set null" }),
  label: text("label"),
  color: text("color").notNull().default("#000000"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
