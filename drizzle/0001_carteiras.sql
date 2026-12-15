CREATE TABLE "poupi"."wallets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"opening_cents" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "poupi"."wallets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "poupi"."transactions" ADD COLUMN "wallet_id" uuid;--> statement-breakpoint
ALTER TABLE "poupi"."transactions" ADD CONSTRAINT "transactions_wallet_id_wallets_id_fk" FOREIGN KEY ("wallet_id") REFERENCES "poupi"."wallets"("id") ON DELETE set null ON UPDATE no action;