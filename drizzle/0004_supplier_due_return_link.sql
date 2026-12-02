ALTER TABLE "cy_invoices" ADD COLUMN "original_invoice_id" integer;--> statement-breakpoint
ALTER TABLE "cy_parties" ADD COLUMN "next_due_date" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "cy_parties" ADD COLUMN "next_due_amount" numeric(14, 2) DEFAULT 0 NOT NULL;