ALTER TABLE "restaurants" ADD COLUMN "enabled_locales" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
UPDATE "restaurants" SET "enabled_locales" = ARRAY["default_locale"];
