-- CreateEnum
CREATE TYPE "SupplierType" AS ENUM ('COMPANY', 'INDIVIDUAL', 'PARTNERSHIP', 'PROPRIETORSHIP');

-- CreateEnum
CREATE TYPE "GstCategory" AS ENUM ('REGISTERED_REGULAR', 'REGISTERED_COMPOSITION', 'UNREGISTERED', 'SEZ', 'OVERSEAS', 'UIN_HOLDERS', 'DEEMED_EXPORT', 'TAX_DEDUCTOR');

-- CreateEnum
CREATE TYPE "MsmeType" AS ENUM ('NONE', 'MICRO', 'SMALL', 'MEDIUM');

-- CreateEnum
CREATE TYPE "AddressType" AS ENUM ('BILLING', 'SHIPPING');

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "supplier_type" "SupplierType" NOT NULL,
    "supplier_group_id" UUID NOT NULL,
    "supplier_group_type" "MasterListType" NOT NULL DEFAULT 'SUPPLIER_GROUP',
    "gst_category" "GstCategory" NOT NULL,
    "gstin" TEXT,
    "pan" TEXT,
    "payment_terms_id" UUID,
    "tds_category_id" UUID,
    "tds_category_type" "MasterListType",
    "reverse_charge" BOOLEAN NOT NULL DEFAULT false,
    "msme_type" "MsmeType" NOT NULL DEFAULT 'NONE',
    "udyam_no" TEXT,
    "notes" TEXT,
    "is_used" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "erp_name" TEXT,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "suppliers_group_type_chk" CHECK ("supplier_group_type" = 'SUPPLIER_GROUP'),
    CONSTRAINT "suppliers_tds_type_chk" CHECK ("tds_category_id" IS NULL OR "tds_category_type" = 'TDS_CATEGORY'),
    CONSTRAINT "suppliers_tds_pan_chk" CHECK ("tds_category_id" IS NULL OR "pan" IS NOT NULL),
    CONSTRAINT "suppliers_msme_udyam_chk" CHECK ("msme_type" = 'NONE' OR "udyam_no" IS NOT NULL),
    CONSTRAINT "suppliers_gstin_category_chk" CHECK (
        ("gst_category" IN ('UNREGISTERED', 'OVERSEAS') AND "gstin" IS NULL)
        OR ("gst_category" NOT IN ('UNREGISTERED', 'OVERSEAS') AND "gstin" IS NOT NULL)
    )
);

-- CreateTable
CREATE TABLE "supplier_addresses" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "address_type" "AddressType" NOT NULL,
    "title" TEXT NOT NULL,
    "line1" TEXT NOT NULL,
    "line2" TEXT,
    "city" TEXT NOT NULL,
    "state_code" TEXT NOT NULL,
    "pincode" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'India',
    "gstin" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "erp_name" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "supplier_addresses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "supplier_addresses_pincode_chk" CHECK ("pincode" ~ '^[0-9]{6}$')
);

-- CreateTable
CREATE TABLE "supplier_contacts" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT,
    "email" TEXT,
    "mobile" TEXT,
    "phone" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "erp_name" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "supplier_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_bank_accounts" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "bank_name" TEXT NOT NULL,
    "account_holder_name" TEXT NOT NULL,
    "account_number" TEXT NOT NULL,
    "ifsc" TEXT NOT NULL,
    "branch" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "erp_bank_account" TEXT,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "supplier_bank_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "supplier_bank_ifsc_chk" CHECK ("ifsc" ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
    CONSTRAINT "supplier_bank_acct_no_chk" CHECK ("account_number" ~ '^[0-9]{6,18}$')
);

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_company_id_code_key" ON "suppliers"("company_id", "code");
CREATE UNIQUE INDEX "suppliers_company_id_lower_name_key" ON "suppliers"("company_id", LOWER("name"));
CREATE INDEX "suppliers_company_id_is_active_idx" ON "suppliers"("company_id", "is_active");

CREATE INDEX "supplier_addresses_supplier_id_idx" ON "supplier_addresses"("supplier_id");
CREATE UNIQUE INDEX "supplier_addresses_one_primary_billing_key" ON "supplier_addresses"("supplier_id") WHERE ("address_type" = 'BILLING' AND "is_primary" = true AND "is_active" = true);

CREATE INDEX "supplier_contacts_supplier_id_idx" ON "supplier_contacts"("supplier_id");
CREATE UNIQUE INDEX "supplier_contacts_one_primary_key" ON "supplier_contacts"("supplier_id") WHERE ("is_primary" = true AND "is_active" = true);

CREATE UNIQUE INDEX "supplier_bank_accounts_supplier_id_account_number_key" ON "supplier_bank_accounts"("supplier_id", "account_number");
CREATE INDEX "supplier_bank_accounts_supplier_id_idx" ON "supplier_bank_accounts"("supplier_id");
CREATE UNIQUE INDEX "supplier_bank_accounts_one_default_key" ON "supplier_bank_accounts"("supplier_id") WHERE ("is_default" = true AND "is_active" = true);

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_supplier_group_id_supplier_group_type_fkey" FOREIGN KEY ("supplier_group_id", "supplier_group_type") REFERENCES "master_list_entries"("id", "list_type") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_payment_terms_id_fkey" FOREIGN KEY ("payment_terms_id") REFERENCES "payment_terms_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_tds_category_id_tds_category_type_fkey" FOREIGN KEY ("tds_category_id", "tds_category_type") REFERENCES "master_list_entries"("id", "list_type") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "supplier_addresses" ADD CONSTRAINT "supplier_addresses_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "supplier_contacts" ADD CONSTRAINT "supplier_contacts_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "supplier_bank_accounts" ADD CONSTRAINT "supplier_bank_accounts_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
