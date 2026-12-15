-- CreateEnum
CREATE TYPE "ItemType" AS ENUM ('GOODS', 'SERVICE');

-- CreateEnum
CREATE TYPE "GstTreatment" AS ENUM ('TAXABLE', 'NIL_RATED', 'EXEMPT', 'NON_GST');

-- CreateTable
CREATE TABLE "items" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "item_code" TEXT NOT NULL,
    "item_name" TEXT NOT NULL,
    "description" TEXT,
    "item_type" "ItemType" NOT NULL,
    "item_group_id" UUID NOT NULL,
    "item_group_type" "MasterListType" NOT NULL DEFAULT 'ITEM_GROUP',
    "stock_uom_id" UUID NOT NULL,
    "stock_uom_type" "MasterListType" NOT NULL DEFAULT 'UOM',
    "hsn_code_id" UUID NOT NULL,
    "can_buy" BOOLEAN NOT NULL DEFAULT true,
    "can_sell" BOOLEAN NOT NULL DEFAULT true,
    "has_variants" BOOLEAN NOT NULL DEFAULT false,
    "variant_of_id" UUID,
    "track_lots" BOOLEAN NOT NULL DEFAULT false,
    "standard_selling_rate" DECIMAL(18,2),
    "standard_buying_rate" DECIMAL(18,2),
    "is_used" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "erp_name" TEXT,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_units" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "uom_id" UUID NOT NULL,
    "uom_type" "MasterListType" NOT NULL DEFAULT 'UOM',
    "conversion_factor" DECIMAL(18,6),
    "is_variable" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "item_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_attributes" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "is_numeric" BOOLEAN NOT NULL DEFAULT false,
    "from_range" DECIMAL(18,3),
    "to_range" DECIMAL(18,3),
    "increment" DECIMAL(18,3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "erp_name" TEXT,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "item_attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_attribute_values" (
    "id" UUID NOT NULL,
    "attribute_id" UUID NOT NULL,
    "value" TEXT NOT NULL,
    "abbreviation" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "item_attribute_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_attribute_links" (
    "id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "attribute_id" UUID NOT NULL,
    "value" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "item_attribute_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hsn_codes" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "kind" "ItemType" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "hsn_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hsn_tax_rates" (
    "id" UUID NOT NULL,
    "hsn_code_id" UUID NOT NULL,
    "valid_from" DATE NOT NULL,
    "min_net_rate" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "max_net_rate" DECIMAL(18,2),
    "gst_rate" DECIMAL(5,2) NOT NULL,
    "gst_treatment" "GstTreatment" NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hsn_tax_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "items_company_id_is_active_idx" ON "items"("company_id", "is_active");

-- CreateIndex
CREATE INDEX "items_variant_of_id_idx" ON "items"("variant_of_id");

-- CreateIndex
CREATE INDEX "items_hsn_code_id_idx" ON "items"("hsn_code_id");

-- CreateIndex
CREATE UNIQUE INDEX "items_company_id_item_code_key" ON "items"("company_id", "item_code");

-- CreateIndex
CREATE UNIQUE INDEX "item_units_item_id_uom_id_key" ON "item_units"("item_id", "uom_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_attributes_company_id_name_key" ON "item_attributes"("company_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "item_attribute_values_attribute_id_value_key" ON "item_attribute_values"("attribute_id", "value");

-- CreateIndex
CREATE UNIQUE INDEX "item_attribute_values_attribute_id_abbreviation_key" ON "item_attribute_values"("attribute_id", "abbreviation");

-- CreateIndex
CREATE UNIQUE INDEX "item_attribute_links_item_id_attribute_id_key" ON "item_attribute_links"("item_id", "attribute_id");

-- CreateIndex
CREATE UNIQUE INDEX "hsn_codes_company_id_code_key" ON "hsn_codes"("company_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "hsn_tax_rates_hsn_code_id_valid_from_min_net_rate_key" ON "hsn_tax_rates"("hsn_code_id", "valid_from", "min_net_rate");

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_item_group_id_item_group_type_fkey" FOREIGN KEY ("item_group_id", "item_group_type") REFERENCES "master_list_entries"("id", "list_type") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_stock_uom_id_stock_uom_type_fkey" FOREIGN KEY ("stock_uom_id", "stock_uom_type") REFERENCES "master_list_entries"("id", "list_type") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_hsn_code_id_fkey" FOREIGN KEY ("hsn_code_id") REFERENCES "hsn_codes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_variant_of_id_fkey" FOREIGN KEY ("variant_of_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_units" ADD CONSTRAINT "item_units_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_units" ADD CONSTRAINT "item_units_uom_id_uom_type_fkey" FOREIGN KEY ("uom_id", "uom_type") REFERENCES "master_list_entries"("id", "list_type") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_attributes" ADD CONSTRAINT "item_attributes_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_attribute_values" ADD CONSTRAINT "item_attribute_values_attribute_id_fkey" FOREIGN KEY ("attribute_id") REFERENCES "item_attributes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_attribute_links" ADD CONSTRAINT "item_attribute_links_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_attribute_links" ADD CONSTRAINT "item_attribute_links_attribute_id_fkey" FOREIGN KEY ("attribute_id") REFERENCES "item_attributes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hsn_codes" ADD CONSTRAINT "hsn_codes_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "hsn_tax_rates" ADD CONSTRAINT "hsn_tax_rates_hsn_code_id_fkey" FOREIGN KEY ("hsn_code_id") REFERENCES "hsn_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written rules Prisma cannot express (REQ-ITM-001..010, DATABASE_DESIGN §2.6)
-- ---------------------------------------------------------------------------

-- Typed links: the group must be an ITEM_GROUP entry and the units UOM entries.
ALTER TABLE "items" ADD CONSTRAINT "items_item_group_type" CHECK ("item_group_type" = 'ITEM_GROUP');
ALTER TABLE "items" ADD CONSTRAINT "items_stock_uom_type" CHECK ("stock_uom_type" = 'UOM');
ALTER TABLE "item_units" ADD CONSTRAINT "item_units_uom_type" CHECK ("uom_type" = 'UOM');

-- Item code: capitals, digits and dashes (variants: main code + value short forms).
ALTER TABLE "items" ADD CONSTRAINT "items_item_code_format" CHECK ("item_code" ~ '^[A-Z0-9][A-Z0-9-]{0,139}$');

-- A main item is not a variant; services have no variants, no lots.
ALTER TABLE "items" ADD CONSTRAINT "items_main_not_variant" CHECK (NOT ("has_variants" AND "variant_of_id" IS NOT NULL));
ALTER TABLE "items" ADD CONSTRAINT "items_service_rules"
    CHECK ("item_type" = 'GOODS' OR (NOT "track_lots" AND NOT "has_variants" AND "variant_of_id" IS NULL));
ALTER TABLE "items" ADD CONSTRAINT "items_rates_not_negative"
    CHECK (COALESCE("standard_selling_rate", 0) >= 0 AND COALESCE("standard_buying_rate", 0) >= 0);

-- A unit has either a fixed conversion (> 0) or is marked as varying.
ALTER TABLE "item_units" ADD CONSTRAINT "item_units_factor_or_variable"
    CHECK (("is_variable" AND "conversion_factor" IS NULL) OR (NOT "is_variable" AND "conversion_factor" > 0));

-- Numeric options need a range and a positive step.
ALTER TABLE "item_attributes" ADD CONSTRAINT "item_attributes_numeric_range"
    CHECK ((NOT "is_numeric" AND "from_range" IS NULL AND "to_range" IS NULL AND "increment" IS NULL)
        OR ("is_numeric" AND "from_range" IS NOT NULL AND "to_range" > "from_range" AND "increment" > 0));
ALTER TABLE "item_attribute_values" ADD CONSTRAINT "item_attribute_values_abbreviation_format"
    CHECK ("abbreviation" ~ '^[A-Z0-9]{1,10}$');

-- HSN/SAC: 6 or 8 digits (owner, Q-028); SAC (services) starts with 99.
ALTER TABLE "hsn_codes" ADD CONSTRAINT "hsn_codes_code_format" CHECK ("code" ~ '^([0-9]{6}|[0-9]{8})$');
ALTER TABLE "hsn_codes" ADD CONSTRAINT "hsn_codes_kind_matches_code"
    CHECK (("kind" = 'SERVICE') = ("code" LIKE '99%'));

-- Rate rows: allowed GST rates; taxable needs a rate, nil/exempt/non-GST are 0; bands are valid.
ALTER TABLE "hsn_tax_rates" ADD CONSTRAINT "hsn_tax_rates_gst_rate_allowed"
    CHECK ("gst_rate" IN (0, 5, 18, 40));
ALTER TABLE "hsn_tax_rates" ADD CONSTRAINT "hsn_tax_rates_treatment_rate"
    CHECK (("gst_treatment" = 'TAXABLE') = ("gst_rate" > 0));
ALTER TABLE "hsn_tax_rates" ADD CONSTRAINT "hsn_tax_rates_band"
    CHECK ("min_net_rate" >= 0 AND ("max_net_rate" IS NULL OR "max_net_rate" > "min_net_rate"));
