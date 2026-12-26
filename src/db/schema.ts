import { sql } from "drizzle-orm";
import { ITEM_STATUSES } from "../lib/dietary";
import { boolean, date, integer, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organization, user } from "./auth-schema";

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
  timeZone: text("time_zone").notNull().default("Europe/Paris"), // IANA zone; scans count in restaurant days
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

// --- Scan analytics (see docs/adr/0001-anonymous-scan-counting.md)

// One random salt per restaurant day, deleted soon after: past visitor hashes become unlinkable.
export const scanSalts = pgTable("scan_salts", {
  day: date("day").primaryKey(),
  salt: text("salt").notNull(),
});

// Raw scans, kept only until rolled up (about two days). No IP address is ever stored.
export const scanEvents = pgTable(
  "scan_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    qrCodeId: text("qr_code_id").notNull(), // no FK: history outlives a deleted QR code
    menuId: uuid("menu_id"),
    tableLabel: text("table_label"),
    locale: text("locale").notNull(),
    day: date("day").notNull(),
    visitorHash: text("visitor_hash").notNull(),
  },
  (t) => [uniqueIndex("scan_events_once_per_day").on(t.qrCodeId, t.day, t.visitorHash)],
);

// Daily totals that feed the charts; kept for 12 months.
export const scanDaily = pgTable(
  "scan_daily",
  {
    restaurantId: uuid("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    tableLabel: text("table_label"),
    locale: text("locale").notNull(),
    menuId: uuid("menu_id"),
    scans: integer("scans").notNull(),
  },
  (t) => [unique("scan_daily_bucket").on(t.restaurantId, t.day, t.tableLabel, t.locale, t.menuId).nullsNotDistinct()],
);

// --- Plans (limits live in src/lib/plans.ts; this row only says which plan applies and why)

export const subscriptions = pgTable("subscriptions", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  // Paid subscription, synced from Stripe webhooks (docs/adr/0006); the organization is the Stripe customer.
  stripeCustomerId: text("stripe_customer_id").unique(),
  stripeSubscriptionId: text("stripe_subscription_id"),
  stripeSubscriptionCreatedAt: timestamp("stripe_subscription_created_at", { withTimezone: true }), // tells a newer subscription from a late event of an older one
  plan: text("plan", { enum: ["pro", "business"] }),
  status: text("status"), // provider status: active, past_due, canceled, ...
  interval: text("interval", { enum: ["month", "year"] }),
  amount: integer("amount"), // price per interval in euro cents, before VAT
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  stripeEventAt: timestamp("stripe_event_at", { withTimezone: true }), // last subscription event applied; older ones are ignored
  // One-time Pro trial; set means the trial has been used.
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  trialReminderSentAt: timestamp("trial_reminder_sent_at", { withTimezone: true }), // cleared when a platform admin extends the trial, so a new reminder goes out
  // Complimentary plan granted by a platform admin; overrides everything while it lasts.
  complimentaryPlan: text("complimentary_plan", { enum: ["pro", "business"] }),
  complimentaryEndsAt: timestamp("complimentary_ends_at", { withTimezone: true }), // null: no end date
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// What platform admins did to an organization, and why (shown on its admin page).
export const adminActions = pgTable("admin_actions", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  adminId: text("admin_id").references(() => user.id, { onDelete: "set null" }),
  kind: text("kind", { enum: ["complimentary", "trial", "suspend", "unsuspend"] }).notNull(),
  detail: text("detail"), // e.g. "business until 2027-01-31", "none"
  note: text("note").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Stripe event IDs already applied, so a redelivered webhook changes nothing.
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});
