-- AlterTable
ALTER TABLE "purchase_invoices" ADD COLUMN     "due_date" DATE,
ADD COLUMN     "is_opening" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "sales_invoices" ADD COLUMN     "due_date" DATE,
ADD COLUMN     "is_opening" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "old_bill_no" TEXT;

-- CreateTable
CREATE TABLE "opening_balances" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "bank_account_id" UUID,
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

    CONSTRAINT "opening_balances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "opening_balances_company_id_code_key" ON "opening_balances"("company_id", "code");

-- AddForeignKey
ALTER TABLE "opening_balances" ADD CONSTRAINT "opening_balances_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opening_balances" ADD CONSTRAINT "opening_balances_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "company_bank_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
