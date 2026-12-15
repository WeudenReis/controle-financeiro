CREATE SCHEMA "poupi";
--> statement-breakpoint
CREATE TABLE "poupi"."accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" text NOT NULL,
	"external_id" text NOT NULL,
	"bank_name" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"subtype" text,
	"number" text,
	"balance_cents" integer DEFAULT 0 NOT NULL,
	"credit_limit_cents" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_external_id_key" UNIQUE("external_id")
);
--> statement-breakpoint
ALTER TABLE "poupi"."accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."activity_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text,
	"summary" text NOT NULL,
	"device" text,
	"data" jsonb
);
--> statement-breakpoint
ALTER TABLE "poupi"."activity_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."app_meta" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."app_meta" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."bank_items" (
	"item_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"connector_name" text,
	"status" text DEFAULT 'ok' NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."bank_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."board_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"column_id" uuid NOT NULL,
	"title" text NOT NULL,
	"notes" text,
	"amount_cents" integer,
	"due_date" date,
	"label" text,
	"goal_id" uuid,
	"position" double precision DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."board_cards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."board_columns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"board_id" uuid NOT NULL,
	"name" text NOT NULL,
	"position" double precision DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."board_columns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."boards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"position" double precision DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."boards" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."budgets" (
	"category" text PRIMARY KEY NOT NULL,
	"limit_cents" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."budgets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"icon" text DEFAULT 'DotsThreeCircle' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	CONSTRAINT "categories_name_type_key" UNIQUE("name","type")
);
--> statement-breakpoint
ALTER TABLE "poupi"."categories" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."category_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"type" text NOT NULL,
	"category" text,
	"nature" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "category_rules_key_type_key" UNIQUE("key","type")
);
--> statement-breakpoint
ALTER TABLE "poupi"."category_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."goal_contributions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"goal_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"date" date NOT NULL,
	"note" text
);
--> statement-breakpoint
ALTER TABLE "poupi"."goal_contributions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"target_cents" integer NOT NULL,
	"deadline" date,
	"icon" text DEFAULT 'Target' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "poupi"."goals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."login_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ip" text NOT NULL,
	"success" boolean NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."login_attempts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."recurrence_overrides" (
	"key" text PRIMARY KEY NOT NULL,
	"decision" text NOT NULL,
	"label" text
);
--> statement-breakpoint
ALTER TABLE "poupi"."recurrence_overrides" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."sync_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trigger" text NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"imported" integer DEFAULT 0 NOT NULL,
	"updated" integer DEFAULT 0 NOT NULL,
	"removed" integer DEFAULT 0 NOT NULL,
	"reconciled" integer DEFAULT 0 NOT NULL,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "poupi"."sync_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"description" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"type" text NOT NULL,
	"category" text NOT NULL,
	"date" date NOT NULL,
	"status" text DEFAULT 'pago' NOT NULL,
	"nature" text DEFAULT 'comum' NOT NULL,
	"source" text DEFAULT 'manual' NOT NULL,
	"notes" text,
	"merchant" text,
	"account_id" uuid,
	"external_id" text,
	"installment_number" integer,
	"installment_total" integer,
	"category_locked" boolean DEFAULT false NOT NULL,
	"nature_locked" boolean DEFAULT false NOT NULL,
	"is_recurring" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_amount_positive" CHECK ("poupi"."transactions"."amount_cents" > 0),
	CONSTRAINT "transactions_type_check" CHECK ("poupi"."transactions"."type" in ('receita', 'despesa'))
);
--> statement-breakpoint
ALTER TABLE "poupi"."transactions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "poupi"."board_cards" ADD CONSTRAINT "board_cards_column_id_board_columns_id_fk" FOREIGN KEY ("column_id") REFERENCES "poupi"."board_columns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poupi"."board_cards" ADD CONSTRAINT "board_cards_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "poupi"."goals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poupi"."board_columns" ADD CONSTRAINT "board_columns_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "poupi"."boards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poupi"."goal_contributions" ADD CONSTRAINT "goal_contributions_goal_id_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "poupi"."goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poupi"."transactions" ADD CONSTRAINT "transactions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "poupi"."accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "accounts_item_id_idx" ON "poupi"."accounts" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "activity_log_at_idx" ON "poupi"."activity_log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "board_cards_column_id_idx" ON "poupi"."board_cards" USING btree ("column_id");--> statement-breakpoint
CREATE INDEX "board_columns_board_id_idx" ON "poupi"."board_columns" USING btree ("board_id");--> statement-breakpoint
CREATE INDEX "goal_contributions_goal_id_idx" ON "poupi"."goal_contributions" USING btree ("goal_id");--> statement-breakpoint
CREATE INDEX "login_attempts_ip_at_idx" ON "poupi"."login_attempts" USING btree ("ip","at");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_external_id_key" ON "poupi"."transactions" USING btree ("external_id") WHERE "poupi"."transactions"."external_id" is not null;--> statement-breakpoint
CREATE INDEX "transactions_date_idx" ON "poupi"."transactions" USING btree ("date");--> statement-breakpoint
CREATE INDEX "transactions_external_id_idx" ON "poupi"."transactions" USING btree ("external_id");