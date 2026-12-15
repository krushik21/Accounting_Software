-- CreateTable
CREATE TABLE "hsn_catalog" (
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "kind" "ItemType" NOT NULL,
    "imported_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hsn_catalog_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "hsn_catalog_description_idx" ON "hsn_catalog"("description");

-- REQ-ITM-011: codes are 2–8 digits; SAC (services) starts with 99.
ALTER TABLE "hsn_catalog" ADD CONSTRAINT "hsn_catalog_code_format" CHECK ("code" ~ '^[0-9]{2,8}$');
ALTER TABLE "hsn_catalog" ADD CONSTRAINT "hsn_catalog_kind_matches_code" CHECK (("kind" = 'SERVICE') = ("code" LIKE '99%'));
