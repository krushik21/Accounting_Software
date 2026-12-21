-- Cancel and correction rule: who cancelled what and why, reversing stock lines, books lock.
ALTER TABLE "purchase_orders" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "purchase_receipts" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "purchase_returns" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "purchase_invoices" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "debit_notes" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "supplier_payments" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "sales_orders" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "delivery_notes" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "sales_returns" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "sales_invoices" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "credit_notes" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "customer_payments" ADD COLUMN "cancelled_at" TIMESTAMPTZ(3), ADD COLUMN "cancel_reason" TEXT, ADD COLUMN "cancelled_by_id" UUID;
ALTER TABLE "stock_ledger_entries" ADD COLUMN "is_reversal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "company_settings" ADD COLUMN "books_locked_until" DATE;
