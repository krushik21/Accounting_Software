-- CreateEnum
CREATE TYPE "MasterListType" AS ENUM ('CUSTOMER_GROUP', 'SUPPLIER_GROUP', 'ITEM_GROUP', 'TERRITORY', 'UOM', 'WAREHOUSE', 'TDS_CATEGORY');

-- CreateEnum
CREATE TYPE "MasterListOrigin" AS ENUM ('ERPNEXT_DEFAULT', 'ADDED');

-- CreateTable
CREATE TABLE "company_bank_accounts" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "bank_name" TEXT NOT NULL,
    "account_name" TEXT NOT NULL,
    "account_number" TEXT NOT NULL,
    "ifsc" TEXT NOT NULL,
    "branch" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "erp_ledger" TEXT,
    "erp_bank_account" TEXT,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "company_bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_terms_templates" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "credit_days" INTEGER NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "erp_name" TEXT,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_terms_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "master_list_entries" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "list_type" "MasterListType" NOT NULL,
    "name" TEXT NOT NULL,
    "parent_name" TEXT,
    "whole_number_only" BOOLEAN NOT NULL DEFAULT false,
    "origin" "MasterListOrigin" NOT NULL DEFAULT 'ADDED',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "erp_name" TEXT,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "master_list_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_settings" (
    "company_id" UUID NOT NULL,
    "default_customer_group_id" UUID,
    "default_customer_group_type" "MasterListType",
    "default_territory_id" UUID,
    "default_territory_type" "MasterListType",
    "bank_transfer_account_id" UUID,
    "cheque_account_id" UUID,
    "upi_account_id" UUID,
    "po_required_for_purchase_invoice" BOOLEAN,
    "so_required_for_sales_invoice" BOOLEAN,
    "supplier_bill_no_unique" BOOLEAN,
    "negative_stock_allowed" BOOLEAN NOT NULL DEFAULT false,
    "gst_round_off_per_component" BOOLEAN NOT NULL DEFAULT false,
    "terms_and_conditions" TEXT,
    "msme_udyam_no" TEXT,
    "lut_no" TEXT,
    "print_bank_account_id" UUID,
    "logo_file" TEXT,
    "signature_file" TEXT,
    "tds_payable_ledger" TEXT,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "company_settings_pkey" PRIMARY KEY ("company_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "company_bank_accounts_company_id_account_number_key" ON "company_bank_accounts"("company_id", "account_number");

-- CreateIndex
CREATE UNIQUE INDEX "company_bank_accounts_company_id_account_name_key" ON "company_bank_accounts"("company_id", "account_name");

-- CreateIndex
CREATE UNIQUE INDEX "payment_terms_templates_company_id_name_key" ON "payment_terms_templates"("company_id", "name");

-- CreateIndex
CREATE INDEX "master_list_entries_company_id_list_type_idx" ON "master_list_entries"("company_id", "list_type");

-- CreateIndex
CREATE UNIQUE INDEX "master_list_entries_company_id_list_type_name_key" ON "master_list_entries"("company_id", "list_type", "name");

-- CreateIndex
CREATE UNIQUE INDEX "master_list_entries_id_list_type_key" ON "master_list_entries"("id", "list_type");

-- AddForeignKey
ALTER TABLE "company_bank_accounts" ADD CONSTRAINT "company_bank_accounts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_terms_templates" ADD CONSTRAINT "payment_terms_templates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "master_list_entries" ADD CONSTRAINT "master_list_entries_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_default_customer_group_id_default_custome_fkey" FOREIGN KEY ("default_customer_group_id", "default_customer_group_type") REFERENCES "master_list_entries"("id", "list_type") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_default_territory_id_default_territory_ty_fkey" FOREIGN KEY ("default_territory_id", "default_territory_type") REFERENCES "master_list_entries"("id", "list_type") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_bank_transfer_account_id_fkey" FOREIGN KEY ("bank_transfer_account_id") REFERENCES "company_bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_cheque_account_id_fkey" FOREIGN KEY ("cheque_account_id") REFERENCES "company_bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_upi_account_id_fkey" FOREIGN KEY ("upi_account_id") REFERENCES "company_bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_print_bank_account_id_fkey" FOREIGN KEY ("print_bank_account_id") REFERENCES "company_bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written rules Prisma cannot express (REQ-MST-001/002/006, DATABASE_DESIGN §2.5)
-- ---------------------------------------------------------------------------

-- At most one default bank account and one default payment terms template per company.
CREATE UNIQUE INDEX "company_bank_accounts_one_default_per_company"
    ON "company_bank_accounts"("company_id") WHERE "is_default";
CREATE UNIQUE INDEX "payment_terms_templates_one_default_per_company"
    ON "payment_terms_templates"("company_id") WHERE "is_default";

-- IFSC: 4 letters, a zero, then 6 letters/digits (RBI format). Stored upper-case.
ALTER TABLE "company_bank_accounts" ADD CONSTRAINT "company_bank_accounts_ifsc_format"
    CHECK ("ifsc" ~ '^[A-Z]{4}0[A-Z0-9]{6}$');

-- Credit days between 0 and 365.
ALTER TABLE "payment_terms_templates" ADD CONSTRAINT "payment_terms_templates_credit_days_range"
    CHECK ("credit_days" BETWEEN 0 AND 365);

-- Default customer group / territory must point at an entry of the right list.
-- The composite FK (id, list_type) is only checked when both columns are set,
-- so the type column is required exactly when the id is set and must be fixed.
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_default_customer_group_type"
    CHECK (("default_customer_group_id" IS NULL AND "default_customer_group_type" IS NULL)
        OR ("default_customer_group_id" IS NOT NULL AND "default_customer_group_type" IS NOT DISTINCT FROM 'CUSTOMER_GROUP'));
ALTER TABLE "company_settings" ADD CONSTRAINT "company_settings_default_territory_type"
    CHECK (("default_territory_id" IS NULL AND "default_territory_type" IS NULL)
        OR ("default_territory_id" IS NOT NULL AND "default_territory_type" IS NOT DISTINCT FROM 'TERRITORY'));
