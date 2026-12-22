CREATE TABLE "poupi"."push_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"name" text NOT NULL,
	"lock" text NOT NULL,
	"sent_at" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_devices_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
ALTER TABLE "poupi"."push_devices" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."reminders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"note_id" uuid,
	"line" boolean DEFAULT false NOT NULL,
	"text" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"every" integer,
	"unit" text,
	"weekdays" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"from_time" text,
	"to_time" text,
	"until" date,
	"alarm" boolean DEFAULT false NOT NULL,
	"insist" integer,
	"next_at" timestamp with time zone,
	"due_at" timestamp with time zone,
	"ring_at" timestamp with time zone,
	"rings" integer DEFAULT 0 NOT NULL,
	"done_at" timestamp with time zone,
	"hold" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."reminders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "poupi"."reminders" ADD CONSTRAINT "reminders_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "poupi"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reminders_ring_at_idx" ON "poupi"."reminders" USING btree ("ring_at");--> statement-breakpoint
CREATE INDEX "reminders_note_id_idx" ON "poupi"."reminders" USING btree ("note_id");--> statement-breakpoint
-- segredo do relógio (drizzle/relogio-lembretes.sql): nasce no banco, pela mão do dono do esquema, e não sai daqui
INSERT INTO "poupi"."app_meta" ("key", "value") VALUES ('reminders_clock', jsonb_build_object('token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))) ON CONFLICT ("key") DO NOTHING;
