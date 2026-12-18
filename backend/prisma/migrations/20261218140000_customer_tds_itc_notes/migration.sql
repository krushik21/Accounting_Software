-- Customer TDS on receipts, blocked ITC (s.17(5)), and reverse charge / place of supply on notes.
ALTER TABLE "customer_payments" ADD COLUMN "tds_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "customer_payment_allocations" ADD COLUMN "tds_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_tds_amount_check" CHECK ("tds_amount" >= 0);
ALTER TABLE "customer_payment_allocations" ADD CONSTRAINT "customer_payment_allocations_tds_amount_check" CHECK ("tds_amount" >= 0);

ALTER TABLE "items" ADD COLUMN "itc_blocked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "purchase_invoice_items" ADD COLUMN "itc_eligible" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "debit_notes"
  ADD COLUMN "is_reverse_charge" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "place_of_supply" TEXT;
ALTER TABLE "credit_notes"
  ADD COLUMN "place_of_supply" TEXT,
  ADD COLUMN "is_export" BOOLEAN NOT NULL DEFAULT false;

-- Notes created before this migration inherit from their invoice.
UPDATE "debit_notes" d SET "is_reverse_charge" = p."is_reverse_charge", "place_of_supply" = p."place_of_supply"
  FROM "purchase_invoices" p WHERE d."purchase_invoice_id" = p."id";
UPDATE "credit_notes" c SET "place_of_supply" = s."place_of_supply", "is_export" = s."is_export"
  FROM "sales_invoices" s WHERE c."sales_invoice_id" = s."id";
