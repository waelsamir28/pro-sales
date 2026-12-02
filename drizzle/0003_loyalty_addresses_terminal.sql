CREATE TABLE "cy_card_transactions" (
	"id" serial PRIMARY KEY NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"reference" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "cy_invoices" ADD COLUMN "discount" numeric(14, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cy_invoices" ADD COLUMN "loyalty_earned" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cy_invoices" ADD COLUMN "loyalty_redeemed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cy_parties" ADD COLUMN "addresses" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "cy_parties" ADD COLUMN "points" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "cy_parties" ADD COLUMN "public_token" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "cy_card_transactions_received_idx" ON "cy_card_transactions" USING btree ("received_at");--> statement-breakpoint
UPDATE "cy_parties" SET "public_token" = md5(random()::text || clock_timestamp()::text || id::text) WHERE "public_token" = '';
