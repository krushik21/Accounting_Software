-- A bill or invoice made from a receipt / delivery also counts against the order line that receipt
-- line came from (so the order cannot be billed for the same goods again). Older bills only counted
-- on the receipt / delivery line: add them to their order lines once.
UPDATE purchase_order_items poi
SET billed_qty = poi.billed_qty + s.q
FROM (
  SELECT COALESCE(ii.po_item_id, pri.po_item_id) AS order_line, SUM(ii.qty) AS q
  FROM purchase_invoice_items ii
  JOIN purchase_invoices i ON i.id = ii.purchase_invoice_id
  JOIN purchase_receipt_items pri ON pri.id = ii.pr_item_id
  WHERE i.status::text NOT IN ('CANCELLED', 'DELETED')
    AND COALESCE(ii.po_item_id, pri.po_item_id) IS NOT NULL
  GROUP BY 1
) s
WHERE poi.id = s.order_line;

UPDATE sales_order_items soi
SET billed_qty = soi.billed_qty + s.q
FROM (
  SELECT COALESCE(ii.so_item_id, dni.so_item_id) AS order_line, SUM(ii.qty) AS q
  FROM sales_invoice_items ii
  JOIN sales_invoices i ON i.id = ii.sales_invoice_id
  JOIN delivery_note_items dni ON dni.id = ii.dln_item_id
  WHERE i.status::text NOT IN ('CANCELLED', 'DELETED')
    AND COALESCE(ii.so_item_id, dni.so_item_id) IS NOT NULL
  GROUP BY 1
) s
WHERE soi.id = s.order_line;
