CREATE TABLE "scan_daily" (
	"restaurant_id" uuid NOT NULL,
	"day" date NOT NULL,
	"table_label" text,
	"locale" text NOT NULL,
	"menu_id" uuid,
	"scans" integer NOT NULL,
	CONSTRAINT "scan_daily_bucket" UNIQUE NULLS NOT DISTINCT("restaurant_id","day","table_label","locale","menu_id")
);
--> statement-breakpoint
CREATE TABLE "scan_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"restaurant_id" uuid NOT NULL,
	"qr_code_id" text NOT NULL,
	"menu_id" uuid,
	"table_label" text,
	"locale" text NOT NULL,
	"day" date NOT NULL,
	"visitor_hash" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scan_salts" (
	"day" date PRIMARY KEY NOT NULL,
	"salt" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "restaurants" ADD COLUMN "time_zone" text DEFAULT 'Europe/Paris' NOT NULL;--> statement-breakpoint
ALTER TABLE "scan_daily" ADD CONSTRAINT "scan_daily_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_events" ADD CONSTRAINT "scan_events_restaurant_id_restaurants_id_fk" FOREIGN KEY ("restaurant_id") REFERENCES "public"."restaurants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "scan_events_once_per_day" ON "scan_events" USING btree ("qr_code_id","day","visitor_hash");