CREATE TABLE "positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"client_id" uuid NOT NULL,
	"as_of" date NOT NULL,
	"asset_class" text NOT NULL,
	"product" text,
	"sub_product" text,
	"name" text NOT NULL,
	"issuer" text,
	"maturity" date,
	"quantity" numeric(20, 6),
	"value" numeric(16, 2) NOT NULL,
	"profitability" numeric(12, 6),
	"rate_label" text,
	"liquidity_days" integer,
	"liquidity" text,
	"import_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quick_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"url" text NOT NULL,
	"icon" text DEFAULT 'link' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "balance_snapshots" ADD COLUMN "available" numeric(16, 2);--> statement-breakpoint
ALTER TABLE "client_notes" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "client_notes" ADD COLUMN "occurred_on" date;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "suitability" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "last_movement_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "imports" ADD COLUMN "kind" text DEFAULT 'planilha' NOT NULL;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "positions_client_date_idx" ON "positions" USING btree ("client_id","as_of");--> statement-breakpoint
CREATE INDEX "positions_maturity_idx" ON "positions" USING btree ("maturity");--> statement-breakpoint
INSERT INTO "quick_links" ("label", "url", "icon", "position") VALUES
	('HUB XP', 'https://hub.xpi.com.br', 'globe', 0),
	('Outlook', 'https://outlook.office.com', 'mail', 1),
	('LinkedIn', 'https://www.linkedin.com', 'users', 2),
	('Mapa de ativos', 'https://hub.xpi.com.br', 'map', 3),
	('Portal de assessores', 'https://hub.xpi.com.br', 'building', 4);
