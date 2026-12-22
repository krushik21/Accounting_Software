ALTER TYPE "PurchaseOrderStatus" ADD VALUE IF NOT EXISTS 'DELETED';
ALTER TYPE "SalesOrderStatus" ADD VALUE IF NOT EXISTS 'DELETED';
ALTER TABLE "purchase_orders" ADD COLUMN "deleted_at" TIMESTAMPTZ(3), ADD COLUMN "deleted_by_id" UUID;
ALTER TABLE "purchase_receipts" ADD COLUMN "deleted_at" TIMESTAMPTZ(3), ADD COLUMN "deleted_by_id" UUID;
ALTER TABLE "purchase_returns" ADD COLUMN "deleted_at" TIMESTAMPTZ(3), ADD COLUMN "deleted_by_id" UUID;
ALTER TABLE "sales_orders" ADD COLUMN "deleted_at" TIMESTAMPTZ(3), ADD COLUMN "deleted_by_id" UUID;
ALTER TABLE "delivery_notes" ADD COLUMN "deleted_at" TIMESTAMPTZ(3), ADD COLUMN "deleted_by_id" UUID;
ALTER TABLE "sales_returns" ADD COLUMN "deleted_at" TIMESTAMPTZ(3), ADD COLUMN "deleted_by_id" UUID;
