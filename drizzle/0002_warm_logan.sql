CREATE TABLE "cy_attendance" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_name" text NOT NULL,
	"check_in" timestamp with time zone DEFAULT now() NOT NULL,
	"check_out" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cy_deliveries" (
	"id" serial PRIMARY KEY NOT NULL,
	"invoice_id" integer NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"driver_name" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cy_deliveries_invoice_id_unique" UNIQUE("invoice_id")
);
--> statement-breakpoint
CREATE TABLE "cy_held_invoices" (
	"id" serial PRIMARY KEY NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_late_fees" (
	"id" serial PRIMARY KEY NOT NULL,
	"installment_id" integer NOT NULL,
	"party_id" integer NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"months" integer DEFAULT 1 NOT NULL,
	"applied_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cy_late_fees_installment_id_unique" UNIQUE("installment_id")
);
--> statement-breakpoint
CREATE TABLE "cy_promotions" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"product_id" integer NOT NULL,
	"kind" text DEFAULT 'buy_free' NOT NULL,
	"buy_qty" integer DEFAULT 1 NOT NULL,
	"free_qty" integer DEFAULT 0 NOT NULL,
	"bundle_price" numeric(14, 2) DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_recurring_expenses" (
	"id" serial PRIMARY KEY NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"day_of_month" integer DEFAULT 1 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_run_month" text
);
--> statement-breakpoint
ALTER TABLE "cy_invoices" ADD COLUMN "payment_ref" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "cy_parties" ADD COLUMN "notes" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "cy_deliveries" ADD CONSTRAINT "cy_deliveries_invoice_id_cy_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."cy_invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_late_fees" ADD CONSTRAINT "cy_late_fees_installment_id_cy_installments_id_fk" FOREIGN KEY ("installment_id") REFERENCES "public"."cy_installments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_late_fees" ADD CONSTRAINT "cy_late_fees_party_id_cy_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."cy_parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_promotions" ADD CONSTRAINT "cy_promotions_product_id_cy_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."cy_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cy_attendance_user_idx" ON "cy_attendance" USING btree ("user_name");