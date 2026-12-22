CREATE TABLE "poupi"."plan_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"moment" text NOT NULL,
	"match" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"match_cents" integer,
	"varies" boolean DEFAULT false NOT NULL,
	"from_month" text NOT NULL,
	"until_month" text,
	"debt_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_items_amount_positive" CHECK ("poupi"."plan_items"."amount_cents" > 0),
	CONSTRAINT "plan_items_kind_check" CHECK ("poupi"."plan_items"."kind" in ('entrada', 'conta', 'reserva')),
	CONSTRAINT "plan_items_moment_check" CHECK ("poupi"."plan_items"."moment" in ('salario', 'comissao'))
);
--> statement-breakpoint
ALTER TABLE "poupi"."plan_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."plan_links" (
	"transaction_id" uuid PRIMARY KEY NOT NULL,
	"item_id" uuid,
	"learned" text,
	"month" text
);
--> statement-breakpoint
ALTER TABLE "poupi"."plan_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."plan_marks" (
	"item_id" uuid NOT NULL,
	"month" text NOT NULL,
	"state" text NOT NULL,
	"amount_cents" integer,
	"date" date,
	CONSTRAINT "plan_marks_item_id_month_pk" PRIMARY KEY("item_id","month"),
	CONSTRAINT "plan_marks_state_check" CHECK ("poupi"."plan_marks"."state" in ('pago', 'pulado'))
);
--> statement-breakpoint
ALTER TABLE "poupi"."plan_marks" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "poupi"."debt_payments" ADD COLUMN "transaction_id" uuid;--> statement-breakpoint
ALTER TABLE "poupi"."debt_payments" ADD COLUMN "auto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "poupi"."debt_payments" ADD COLUMN "month" text;--> statement-breakpoint
ALTER TABLE "poupi"."plan_items" ADD CONSTRAINT "plan_items_debt_id_debts_id_fk" FOREIGN KEY ("debt_id") REFERENCES "poupi"."debts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poupi"."plan_links" ADD CONSTRAINT "plan_links_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "poupi"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poupi"."plan_links" ADD CONSTRAINT "plan_links_item_id_plan_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "poupi"."plan_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poupi"."plan_marks" ADD CONSTRAINT "plan_marks_item_id_plan_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "poupi"."plan_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plan_links_item_id_idx" ON "poupi"."plan_links" USING btree ("item_id");--> statement-breakpoint
ALTER TABLE "poupi"."debt_payments" ADD CONSTRAINT "debt_payments_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "poupi"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "debt_payments_transaction_debt_key" ON "poupi"."debt_payments" USING btree ("transaction_id","debt_id");