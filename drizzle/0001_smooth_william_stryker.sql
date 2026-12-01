CREATE TABLE "cy_import_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'applied' NOT NULL,
	"created_by" text NOT NULL,
	"created_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"snapshots" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "cy_import_runs_created_idx" ON "cy_import_runs" USING btree ("created_at");