CREATE TABLE "cy_backup_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"checksum" text DEFAULT '' NOT NULL,
	"encrypted" boolean DEFAULT false NOT NULL,
	"storage" text DEFAULT 'local' NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_batches" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"batch_number" text NOT NULL,
	"expiry_date" text,
	"quantity" integer DEFAULT 0 NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"invoice_id" integer
);
--> statement-breakpoint
CREATE TABLE "cy_cash_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"payment_method" text DEFAULT 'نقدي' NOT NULL,
	"invoice_id" integer,
	"user_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_installments" (
	"id" serial PRIMARY KEY NOT NULL,
	"invoice_id" integer NOT NULL,
	"party_id" integer NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"paid" numeric(14, 2) DEFAULT 0 NOT NULL,
	"due_date" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_invoice_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"invoice_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"name" text NOT NULL,
	"sku" text NOT NULL,
	"quantity" integer NOT NULL,
	"price" numeric(14, 2) NOT NULL,
	"cost" numeric(14, 2) NOT NULL,
	"unit" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_invoices" (
	"id" serial PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"type" text NOT NULL,
	"party_id" integer,
	"party_name" text NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"paid" numeric(14, 2) NOT NULL,
	"cost" numeric(14, 2) DEFAULT 0 NOT NULL,
	"payment_method" text DEFAULT 'نقدي' NOT NULL,
	"user_name" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cy_invoices_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "cy_ledger" (
	"id" serial PRIMARY KEY NOT NULL,
	"party_id" integer NOT NULL,
	"invoice_id" integer,
	"description" text NOT NULL,
	"debit" numeric(14, 2) DEFAULT 0 NOT NULL,
	"credit" numeric(14, 2) DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_login_attempts" (
	"id" serial PRIMARY KEY NOT NULL,
	"key_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cy_login_attempts_key_hash_unique" UNIQUE("key_hash")
);
--> statement-breakpoint
CREATE TABLE "cy_notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"channel" text DEFAULT 'whatsapp' NOT NULL,
	"recipient" text NOT NULL,
	"message" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"provider_ref" text DEFAULT '' NOT NULL,
	"error" text DEFAULT '' NOT NULL,
	"related_type" text DEFAULT '' NOT NULL,
	"related_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cy_parties" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"opening_balance" numeric(14, 2) DEFAULT 0 NOT NULL,
	"balance" numeric(14, 2) DEFAULT 0 NOT NULL,
	"credit_limit" numeric(14, 2) DEFAULT 10000 NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_product_units" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"name" text NOT NULL,
	"factor" integer NOT NULL,
	"barcode" text DEFAULT '' NOT NULL,
	"price" numeric(14, 2)
);
--> statement-breakpoint
CREATE TABLE "cy_products" (
	"id" serial PRIMARY KEY NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"unit" text DEFAULT 'قطعة' NOT NULL,
	"cost" numeric(14, 2) DEFAULT 0 NOT NULL,
	"price" numeric(14, 2) NOT NULL,
	"wholesale_price" numeric(14, 2) DEFAULT 0 NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"min_stock" integer DEFAULT 10 NOT NULL,
	"expiry" text,
	"warehouse" text DEFAULT 'المخزن الرئيسي' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "cy_products_sku_unique" UNIQUE("sku")
);
--> statement-breakpoint
CREATE TABLE "cy_purchase_order_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"order_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"name" text NOT NULL,
	"sku" text NOT NULL,
	"quantity" integer NOT NULL,
	"price" numeric(14, 2) NOT NULL,
	"received_qty" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_purchase_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"supplier_party_id" integer,
	"supplier_name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"total" numeric(14, 2) DEFAULT 0 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"received_at" timestamp with time zone,
	CONSTRAINT "cy_purchase_orders_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "cy_quotation_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"quotation_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"name" text NOT NULL,
	"sku" text NOT NULL,
	"quantity" integer NOT NULL,
	"price" numeric(14, 2) NOT NULL,
	"unit" text DEFAULT 'قطعة' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_quotations" (
	"id" serial PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"party_id" integer,
	"party_name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"total" numeric(14, 2) DEFAULT 0 NOT NULL,
	"valid_until" text,
	"note" text DEFAULT '' NOT NULL,
	"created_by" text NOT NULL,
	"converted_invoice_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cy_quotations_number_unique" UNIQUE("number")
);
--> statement-breakpoint
CREATE TABLE "cy_reservations" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"party_id" integer,
	"party_name" text NOT NULL,
	"quantity" integer NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"invoice_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cy_sessions" (
	"id" serial PRIMARY KEY NOT NULL,
	"token_hash" text NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "cy_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "cy_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_shifts" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_name" text NOT NULL,
	"opening" numeric(14, 2) NOT NULL,
	"closing" numeric(14, 2),
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "cy_stock_moves" (
	"id" serial PRIMARY KEY NOT NULL,
	"product_id" integer NOT NULL,
	"quantity" integer NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cy_users" (
	"id" serial PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"pin_hash" text,
	"role" text DEFAULT 'cashier' NOT NULL,
	"permissions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "cy_users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
ALTER TABLE "cy_batches" ADD CONSTRAINT "cy_batches_product_id_cy_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."cy_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_batches" ADD CONSTRAINT "cy_batches_invoice_id_cy_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."cy_invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_cash_entries" ADD CONSTRAINT "cy_cash_entries_invoice_id_cy_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."cy_invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_installments" ADD CONSTRAINT "cy_installments_invoice_id_cy_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."cy_invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_installments" ADD CONSTRAINT "cy_installments_party_id_cy_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."cy_parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_invoice_items" ADD CONSTRAINT "cy_invoice_items_invoice_id_cy_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."cy_invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_invoice_items" ADD CONSTRAINT "cy_invoice_items_product_id_cy_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."cy_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_invoices" ADD CONSTRAINT "cy_invoices_party_id_cy_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."cy_parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_ledger" ADD CONSTRAINT "cy_ledger_party_id_cy_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."cy_parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_ledger" ADD CONSTRAINT "cy_ledger_invoice_id_cy_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."cy_invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_product_units" ADD CONSTRAINT "cy_product_units_product_id_cy_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."cy_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_purchase_order_items" ADD CONSTRAINT "cy_purchase_order_items_order_id_cy_purchase_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."cy_purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_purchase_order_items" ADD CONSTRAINT "cy_purchase_order_items_product_id_cy_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."cy_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_purchase_orders" ADD CONSTRAINT "cy_purchase_orders_supplier_party_id_cy_parties_id_fk" FOREIGN KEY ("supplier_party_id") REFERENCES "public"."cy_parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_quotation_items" ADD CONSTRAINT "cy_quotation_items_quotation_id_cy_quotations_id_fk" FOREIGN KEY ("quotation_id") REFERENCES "public"."cy_quotations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_quotation_items" ADD CONSTRAINT "cy_quotation_items_product_id_cy_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."cy_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_quotations" ADD CONSTRAINT "cy_quotations_party_id_cy_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."cy_parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_quotations" ADD CONSTRAINT "cy_quotations_converted_invoice_id_cy_invoices_id_fk" FOREIGN KEY ("converted_invoice_id") REFERENCES "public"."cy_invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_reservations" ADD CONSTRAINT "cy_reservations_product_id_cy_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."cy_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_reservations" ADD CONSTRAINT "cy_reservations_party_id_cy_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."cy_parties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_reservations" ADD CONSTRAINT "cy_reservations_invoice_id_cy_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."cy_invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_sessions" ADD CONSTRAINT "cy_sessions_user_id_cy_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."cy_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cy_stock_moves" ADD CONSTRAINT "cy_stock_moves_product_id_cy_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."cy_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cy_backup_runs_created_idx" ON "cy_backup_runs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "cy_batches_product_idx" ON "cy_batches" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "cy_batches_expiry_idx" ON "cy_batches" USING btree ("expiry_date");--> statement-breakpoint
CREATE INDEX "cy_cash_entries_created_idx" ON "cy_cash_entries" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "cy_cash_entries_type_idx" ON "cy_cash_entries" USING btree ("type");--> statement-breakpoint
CREATE INDEX "cy_installments_due_idx" ON "cy_installments" USING btree ("due_date");--> statement-breakpoint
CREATE INDEX "cy_installments_party_idx" ON "cy_installments" USING btree ("party_id");--> statement-breakpoint
CREATE INDEX "cy_invoice_items_invoice_idx" ON "cy_invoice_items" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "cy_invoice_items_product_idx" ON "cy_invoice_items" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "cy_invoices_created_idx" ON "cy_invoices" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "cy_invoices_party_idx" ON "cy_invoices" USING btree ("party_id");--> statement-breakpoint
CREATE INDEX "cy_invoices_type_idx" ON "cy_invoices" USING btree ("type");--> statement-breakpoint
CREATE INDEX "cy_ledger_party_idx" ON "cy_ledger" USING btree ("party_id");--> statement-breakpoint
CREATE INDEX "cy_ledger_created_idx" ON "cy_ledger" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "cy_notifications_status_idx" ON "cy_notifications" USING btree ("status");--> statement-breakpoint
CREATE INDEX "cy_notifications_created_idx" ON "cy_notifications" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "cy_parties_type_idx" ON "cy_parties" USING btree ("type");--> statement-breakpoint
CREATE INDEX "cy_parties_active_idx" ON "cy_parties" USING btree ("active");--> statement-breakpoint
CREATE INDEX "cy_product_units_product_idx" ON "cy_product_units" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "cy_products_sku_idx" ON "cy_products" USING btree ("sku");--> statement-breakpoint
CREATE INDEX "cy_products_category_idx" ON "cy_products" USING btree ("category");--> statement-breakpoint
CREATE INDEX "cy_products_active_idx" ON "cy_products" USING btree ("active");--> statement-breakpoint
CREATE INDEX "cy_purchase_order_items_order_idx" ON "cy_purchase_order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "cy_purchase_orders_status_idx" ON "cy_purchase_orders" USING btree ("status");--> statement-breakpoint
CREATE INDEX "cy_purchase_orders_created_idx" ON "cy_purchase_orders" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "cy_quotation_items_quotation_idx" ON "cy_quotation_items" USING btree ("quotation_id");--> statement-breakpoint
CREATE INDEX "cy_quotations_status_idx" ON "cy_quotations" USING btree ("status");--> statement-breakpoint
CREATE INDEX "cy_quotations_created_idx" ON "cy_quotations" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "cy_reservations_product_idx" ON "cy_reservations" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "cy_reservations_status_idx" ON "cy_reservations" USING btree ("status");--> statement-breakpoint
CREATE INDEX "cy_sessions_user_idx" ON "cy_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "cy_stock_moves_product_idx" ON "cy_stock_moves" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "cy_stock_moves_created_idx" ON "cy_stock_moves" USING btree ("created_at");