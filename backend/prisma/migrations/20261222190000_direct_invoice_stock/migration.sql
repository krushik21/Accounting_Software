-- A bill with no receipt / an invoice with no delivery moves stock itself.
ALTER TYPE "StockVoucherType" ADD VALUE IF NOT EXISTS 'PURCHASE_INVOICE';
ALTER TYPE "StockVoucherType" ADD VALUE IF NOT EXISTS 'SALES_INVOICE';

ALTER TABLE "purchase_invoices" ADD COLUMN "warehouse_id" UUID;
ALTER TABLE "purchase_invoice_items" ADD COLUMN "lot_number" TEXT;
ALTER TABLE "sales_invoices" ADD COLUMN "warehouse_id" UUID;
ALTER TABLE "sales_invoice_items" ADD COLUMN "lot_number" TEXT;
