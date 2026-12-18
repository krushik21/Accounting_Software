-- Bill quantity matching: a purchase invoice line may not exceed what was received (or ordered).
ALTER TABLE "purchase_order_items"   ADD COLUMN "billed_qty" DECIMAL(14,3) NOT NULL DEFAULT 0;
ALTER TABLE "purchase_receipt_items" ADD COLUMN "billed_qty" DECIMAL(14,3) NOT NULL DEFAULT 0;
ALTER TABLE "company_settings"       ADD COLUMN "bill_qty_tolerance_percent" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- Back-fill from invoices already saved (every existing invoice counts, drafts included).
UPDATE "purchase_order_items" p SET "billed_qty" = s.q
FROM (SELECT "po_item_id" AS id, SUM("qty") AS q FROM "purchase_invoice_items"
      WHERE "po_item_id" IS NOT NULL AND "pr_item_id" IS NULL GROUP BY "po_item_id") s
WHERE p."id" = s.id;
UPDATE "purchase_receipt_items" r SET "billed_qty" = s.q
FROM (SELECT "pr_item_id" AS id, SUM("qty") AS q FROM "purchase_invoice_items"
      WHERE "pr_item_id" IS NOT NULL GROUP BY "pr_item_id") s
WHERE r."id" = s.id;
