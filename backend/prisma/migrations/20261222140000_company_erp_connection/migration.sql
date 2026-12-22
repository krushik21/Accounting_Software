-- AlterTable
ALTER TABLE "companies"
  ADD COLUMN "erp_base_url" TEXT,
  ADD COLUMN "erp_site_name" TEXT,
  ADD COLUMN "erp_key_hint" TEXT,
  ADD COLUMN "connection_checked_at" TIMESTAMPTZ(3);
