CREATE TABLE "poupi"."debt_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"debt_id" uuid NOT NULL,
	"amount_cents" integer NOT NULL,
	"date" date NOT NULL,
	"note" text,
	CONSTRAINT "debt_payments_amount_positive" CHECK ("poupi"."debt_payments"."amount_cents" > 0)
);
--> statement-breakpoint
ALTER TABLE "poupi"."debt_payments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "poupi"."debts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"total_cents" integer NOT NULL,
	"monthly_cents" integer,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debts_total_positive" CHECK ("poupi"."debts"."total_cents" > 0)
);
--> statement-breakpoint
ALTER TABLE "poupi"."debts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "poupi"."debt_payments" ADD CONSTRAINT "debt_payments_debt_id_debts_id_fk" FOREIGN KEY ("debt_id") REFERENCES "poupi"."debts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "debt_payments_debt_id_idx" ON "poupi"."debt_payments" USING btree ("debt_id");