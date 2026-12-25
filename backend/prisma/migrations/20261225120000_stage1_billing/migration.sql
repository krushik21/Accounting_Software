-- Stage 1: kasar and cash discount, rate-difference notes, invoice series.
ALTER TABLE "customer_payment_allocations" ADD COLUMN "kasar_amount" DECIMAL(14,2) NOT NULL DEFAULT 0, ADD COLUMN "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "supplier_payment_allocations" ADD COLUMN "kasar_amount" DECIMAL(14,2) NOT NULL DEFAULT 0, ADD COLUMN "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "customer_payments" ADD COLUMN "kasar_amount" DECIMAL(14,2) NOT NULL DEFAULT 0, ADD COLUMN "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "supplier_payments" ADD COLUMN "kasar_amount" DECIMAL(14,2) NOT NULL DEFAULT 0, ADD COLUMN "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "payment_terms_templates" ADD COLUMN "discount_percent" DECIMAL(5,2), ADD COLUMN "discount_days" INTEGER;
ALTER TABLE "credit_notes" ADD COLUMN "rate_only" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "debit_notes" ADD COLUMN "rate_only" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "sales_invoices" ADD COLUMN "series" TEXT NOT NULL DEFAULT 'SALES';
ALTER TABLE "customer_payment_allocations" ADD CONSTRAINT "customer_payment_allocations_writeoff_check" CHECK ("kasar_amount" >= 0 AND "discount_amount" >= 0);
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_writeoff_check" CHECK ("kasar_amount" >= 0 AND "discount_amount" >= 0);
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_writeoff_check" CHECK ("kasar_amount" >= 0 AND "discount_amount" >= 0);
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_writeoff_check" CHECK ("kasar_amount" >= 0 AND "discount_amount" >= 0);
