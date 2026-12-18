-- A debit / credit note may not return more than was invoiced, counting earlier notes.
ALTER TABLE "purchase_invoice_items" ADD COLUMN "debited_qty" DECIMAL(14,3) NOT NULL DEFAULT 0;
ALTER TABLE "sales_invoice_items"    ADD COLUMN "credited_qty" DECIMAL(14,3) NOT NULL DEFAULT 0;

UPDATE "purchase_invoice_items" p SET "debited_qty" = s.q
FROM (SELECT "pi_item_id" AS id, SUM("qty") AS q FROM "debit_note_items" GROUP BY "pi_item_id") s
WHERE p."id" = s.id;
UPDATE "sales_invoice_items" p SET "credited_qty" = s.q
FROM (SELECT "si_item_id" AS id, SUM("qty") AS q FROM "credit_note_items" GROUP BY "si_item_id") s
WHERE p."id" = s.id;
