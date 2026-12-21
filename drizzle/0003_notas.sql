CREATE TABLE "poupi"."note_folders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."note_folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."notes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"folder_id" uuid,
	"state" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"preview" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"place" jsonb,
	"edited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "poupi"."notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "poupi"."notes" ADD CONSTRAINT "notes_folder_id_note_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "poupi"."note_folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notes_edited_at_idx" ON "poupi"."notes" USING btree ("edited_at");