-- Sales matching: deliveries fit the sales order, invoices fit what was delivered (or ordered).
ALTER TABLE "sales_order_items"    ADD COLUMN "billed_qty" DECIMAL(14,3) NOT NULL DEFAULT 0;
ALTER TABLE "delivery_note_items"  ADD COLUMN "billed_qty" DECIMAL(14,3) NOT NULL DEFAULT 0;
ALTER TABLE "company_settings"     ADD COLUMN "delivery_qty_tolerance_percent" DECIMAL(5,2) NOT NULL DEFAULT 0;

UPDATE "sales_order_items" p SET "billed_qty" = s.q
FROM (SELECT "so_item_id" AS id, SUM("qty") AS q FROM "sales_invoice_items"
      WHERE "so_item_id" IS NOT NULL AND "dln_item_id" IS NULL GROUP BY "so_item_id") s
WHERE p."id" = s.id;
UPDATE "delivery_note_items" d SET "billed_qty" = s.q
FROM (SELECT "dln_item_id" AS id, SUM("qty") AS q FROM "sales_invoice_items"
      WHERE "dln_item_id" IS NOT NULL GROUP BY "dln_item_id") s
WHERE d."id" = s.id;
