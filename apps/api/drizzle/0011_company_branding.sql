CREATE TABLE "company_branding" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" bigint NOT NULL,
	"company_id" uuid NOT NULL,
	"logo_url" varchar(500),
	"primary_color" varchar(7),
	"secondary_color" varchar(7),
	"background_color" varchar(7),
	"terms_of_use" text,
	"support_channels" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "company_branding_company_unique" UNIQUE("company_id"),
	CONSTRAINT "company_branding_primary_color_hex" CHECK ("company_branding"."primary_color" IS NULL OR "company_branding"."primary_color" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "company_branding_secondary_color_hex" CHECK ("company_branding"."secondary_color" IS NULL OR "company_branding"."secondary_color" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "company_branding_background_color_hex" CHECK ("company_branding"."background_color" IS NULL OR "company_branding"."background_color" ~ '^#[0-9a-fA-F]{6}$'),
	CONSTRAINT "company_branding_logo_url_http" CHECK ("company_branding"."logo_url" IS NULL OR "company_branding"."logo_url" ~ '^https?://')
);
--> statement-breakpoint
ALTER TABLE "company_branding" ADD CONSTRAINT "company_branding_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE no action ON UPDATE no action;