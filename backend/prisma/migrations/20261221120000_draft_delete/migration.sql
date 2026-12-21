ALTER TYPE "DocStatus" ADD VALUE IF NOT EXISTS 'DELETED';
ALTER TABLE "purchase_invoices" ADD COLUMN "deleted_at" TIMESTAMPTZ(3), ADD COLUMN "deleted_by_id" UUID;
ALTER TABLE "debit_notes" ADD COLUMN "deleted_at" TIMESTAMPTZ(3), ADD COLUMN "deleted_by_id" UUID;
ALTER TABLE "sales_invoices" ADD COLUMN "deleted_at" TIMESTAMPTZ(3), ADD COLUMN "deleted_by_id" UUID;
ALTER TABLE "credit_notes" ADD COLUMN "deleted_at" TIMESTAMPTZ(3), ADD COLUMN "deleted_by_id" UUID;
