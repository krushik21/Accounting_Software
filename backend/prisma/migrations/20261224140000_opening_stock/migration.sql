-- AlterEnum
ALTER TYPE "StockVoucherType" ADD VALUE 'OPENING_STOCK';

-- CreateTable
CREATE TABLE "opening_stocks" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "item_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "warehouse_type" "MasterListType" NOT NULL DEFAULT 'WAREHOUSE',
    "uom_id" UUID NOT NULL,
    "uom_type" "MasterListType" NOT NULL DEFAULT 'UOM',
    "lot_number" TEXT NOT NULL DEFAULT '',
    "qty" DECIMAL(14,3) NOT NULL,
    "rate" DECIMAL(14,2) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "as_on_date" DATE NOT NULL,
    "status" "DocStatus" NOT NULL DEFAULT 'SUBMITTED',
    "erp_name" TEXT,
    "sync_status" "SyncStatus" NOT NULL DEFAULT 'PENDING',
    "sync_error" TEXT,
    "created_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "opening_stocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "opening_stocks_company_id_code_key" ON "opening_stocks"("company_id", "code");

-- AddForeignKey
ALTER TABLE "opening_stocks" ADD CONSTRAINT "opening_stocks_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opening_stocks" ADD CONSTRAINT "opening_stocks_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opening_stocks" ADD CONSTRAINT "opening_stocks_warehouse_id_warehouse_type_fkey" FOREIGN KEY ("warehouse_id", "warehouse_type") REFERENCES "master_list_entries"("id", "list_type") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opening_stocks" ADD CONSTRAINT "opening_stocks_uom_id_uom_type_fkey" FOREIGN KEY ("uom_id", "uom_type") REFERENCES "master_list_entries"("id", "list_type") ON DELETE RESTRICT ON UPDATE CASCADE;
